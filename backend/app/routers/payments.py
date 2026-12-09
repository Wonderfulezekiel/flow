import asyncio
import secrets
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request, Response, status

from app.core.mail import send_gmail_notification
from app.core.security import AuthUser, verify_supabase_token
from app.schemas import FlutterwaveInitRequest, FlutterwaveVerifyRequest
from app.services.telegram_service import get_activation_payload_for_user

router = APIRouter(prefix="/api/v1/payments/flutterwave", tags=["payments"])


def _find_plan(plans: list[dict[str, Any]], slug: str) -> dict[str, Any]:
    for plan in plans:
        if plan.get("slug") == slug:
            return plan
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected membership plan is unavailable.")


def _resolve_redirect_url(request: Request, fallback_base: str, allowed_origins: list[str]) -> str:
    origin = (request.headers.get("origin") or "").strip().rstrip("/")
    if origin and origin in allowed_origins:
        return f"{origin}/dashboard?payment=callback"
    return f"{fallback_base.rstrip('/')}/dashboard?payment=callback"


@router.post("/initialize")
async def initialize_flutterwave_payment(
    payload: FlutterwaveInitRequest,
    request: Request,
    user: AuthUser = Depends(verify_supabase_token),
) -> dict[str, Any]:
    supabase = request.app.state.supabase
    flutterwave = request.app.state.flutterwave
    settings = request.app.state.settings

    profiles, memberships, plans = await asyncio.gather(
        supabase.request(
            "GET",
            "/profiles",
            token=user.access_token,
            params={"select": "id,full_name,email,whatsapp_phone", "id": f"eq.{user.user_id}", "limit": "1"},
        ),
        supabase.request(
            "GET",
            "/memberships",
            token=user.access_token,
            params={
                "select": "id,user_id,plan_slug,status,amount_ngn,payment_provider,payment_reference",
                "user_id": f"eq.{user.user_id}",
                "order": "created_at.desc",
                "limit": "1",
            },
        ),
        supabase.get_active_plans(),
    )

    profile = profiles[0] if isinstance(profiles, list) and profiles else None
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete your member profile before starting payment.",
        )

    current = memberships[0] if isinstance(memberships, list) and memberships else None
    if current and current.get("status") == "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Your membership is already active.",
        )

    target_slug = payload.plan_slug or (current.get("plan_slug") if current else "monthly")
    selected_plan = _find_plan(plans, target_slug)
    tx_ref = f"flow-{selected_plan['slug']}-{user.user_id[:8]}-{uuid4().hex[:10]}"

    redirect_url = _resolve_redirect_url(request, settings.frontend_base_url, settings.cors_origins)
    checkout_url = await flutterwave.create_standard_payment(
        tx_ref=tx_ref,
        amount_ngn=int(selected_plan["price_ngn"]),
        redirect_url=redirect_url,
        customer_email=user.email or profile["email"],
        customer_name=profile["full_name"],
        customer_phone=profile["whatsapp_phone"],
        plan_slug=selected_plan["slug"],
        plan_name=selected_plan["name"],
        duration_label=selected_plan["duration_label"],
        user_id=user.user_id,
    )

    if current and current.get("status") in {"pending_payment", "payment_submitted"}:
        await supabase.request(
            "PATCH",
            "/memberships",
            token=user.access_token,
            params={"id": f"eq.{current['id']}"},
            json_body={
                "plan_slug": selected_plan["slug"],
                "amount_ngn": selected_plan["price_ngn"],
                "payment_provider": "flutterwave",
                "payment_reference": tx_ref,
            },
        )
    else:
        await supabase.request(
            "POST",
            "/memberships",
            token=user.access_token,
            json_body={
                "user_id": user.user_id,
                "plan_slug": selected_plan["slug"],
                "status": "pending_payment",
                "amount_ngn": selected_plan["price_ngn"],
                "payment_provider": "flutterwave",
                "payment_reference": tx_ref,
            },
        )

    return {
        "checkout_url": checkout_url,
        "tx_ref": tx_ref,
        "mode": settings.flw_active_mode,
        "plan": selected_plan,
    }


async def _activate_verified_transaction(
    *,
    supabase: Any,
    settings: Any,
    tx: dict[str, Any],
    background_tasks: BackgroundTasks,
    expected_user_id: str | None = None,
    expected_tx_ref: str | None = None,
    user_token: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    if str(tx.get("status") or "").lower() != "successful":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Transaction status is '{tx.get('status')}', not successful.",
        )

    currency = str(tx.get("currency") or "").upper()
    if currency != "NGN":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid transaction currency.",
        )

    tx_ref = str(tx.get("tx_ref") or "").strip()
    if expected_tx_ref and tx_ref and expected_tx_ref != tx_ref:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Transaction reference mismatch.",
        )

    meta = tx.get("meta") if isinstance(tx.get("meta"), dict) else {}
    meta_user_id = str(meta.get("user_id") or "").strip() or expected_user_id
    if expected_user_id and meta_user_id and meta_user_id != expected_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Transaction does not belong to the signed-in member.",
        )

    plans = await supabase.get_active_plans()
    meta_plan_slug = str(meta.get("plan_slug") or "").strip()

    existing_membership: dict[str, Any] | None = None
    if user_token and expected_user_id:
        rows = await supabase.request(
            "GET",
            "/memberships",
            token=user_token,
            params={
                "select": "id,user_id,plan_slug,status,amount_ngn,payment_reference",
                "user_id": f"eq.{expected_user_id}",
                "order": "created_at.desc",
                "limit": "1",
            },
        )
        existing_membership = rows[0] if isinstance(rows, list) and rows else None

    if not meta_plan_slug and existing_membership:
        meta_plan_slug = str(existing_membership.get("plan_slug") or "monthly")

    # Fallback inference from tx_ref prefix: flow-<plan_slug>-<uid8>-...
    if not meta_plan_slug and tx_ref.startswith("flow-"):
        parts = tx_ref.split("-")
        if len(parts) >= 2:
            meta_plan_slug = parts[1]

    selected_plan = _find_plan(plans, meta_plan_slug or "monthly")
    paid_amount = float(tx.get("amount") or 0)
    if paid_amount < float(selected_plan["price_ngn"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Paid amount is less than the selected membership plan amount.",
        )

    flw_ref = str(tx.get("flw_ref") or tx.get("id") or tx_ref).strip()
    if not settings.flow_db_rpc_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="FLOW_DB_RPC_SECRET is not configured in backend/.env.",
        )

    was_already_active = bool(existing_membership and existing_membership.get("status") == "active")

    rpc_rows = await supabase.rpc(
        "server_confirm_flutterwave_payment",
        {
            "p_secret": settings.flow_db_rpc_secret,
            "p_tx_ref": tx_ref,
            "p_user_id": meta_user_id,
            "p_plan_slug": selected_plan["slug"],
            "p_amount_ngn": int(selected_plan["price_ngn"]),
            "p_flw_ref": flw_ref,
            "p_months": int(selected_plan.get("duration_months") or 1),
        },
    )
    updated_membership = rpc_rows[0] if isinstance(rpc_rows, list) and rpc_rows else existing_membership

    if not updated_membership:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Matching membership record could not be located for this transaction.",
        )

    if not was_already_active:
        customer = tx.get("customer") if isinstance(tx.get("customer"), dict) else {}
        customer_name = str(customer.get("name") or meta.get("full_name") or "Flow Member")
        customer_email = str(customer.get("email") or "")
        customer_phone = str(meta.get("whatsapp_phone") or customer.get("phone_number") or "Check dashboard")
        background_tasks.add_task(
            send_gmail_notification,
            settings,
            subject=f"[Flow Community] Payment verified ({settings.flw_active_mode.upper()}): {customer_name}",
            body=(
                "Flutterwave automatically verified a membership payment.\n\n"
                f"Mode: {settings.flw_active_mode.upper()}\n"
                f"Member: {customer_name}\n"
                f"Email: {customer_email}\n"
                f"WhatsApp: {customer_phone}\n"
                f"Plan: {selected_plan['name']} ({selected_plan['duration_label']})\n"
                f"Amount: NGN {selected_plan['price_ngn']:,}\n"
                f"Payment Type: {tx.get('payment_type', 'unknown')}\n"
                f"Flutterwave Ref: {flw_ref}\n"
                f"Tx Ref: {tx_ref}\n\n"
                "Reach out to this member on WhatsApp to welcome them into the community.\n"
            ),
        )

    return updated_membership, selected_plan


@router.post("/verify")
async def verify_flutterwave_payment(
    payload: FlutterwaveVerifyRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    user: AuthUser = Depends(verify_supabase_token),
) -> dict[str, Any]:
    supabase = request.app.state.supabase
    flutterwave = request.app.state.flutterwave
    settings = request.app.state.settings

    tx = await flutterwave.verify_transaction(payload.transaction_id)
    membership, plan = await _activate_verified_transaction(
        supabase=supabase,
        settings=settings,
        tx=tx,
        background_tasks=background_tasks,
        expected_user_id=user.user_id,
        expected_tx_ref=payload.tx_ref,
        user_token=user.access_token,
    )

    telegram_activation: dict[str, Any] | None = None
    if settings.flow_db_rpc_secret:
        try:
            tg_res = await get_activation_payload_for_user(
                user.user_id,
                supabase=supabase,
                telegram=request.app.state.telegram,
                settings=settings,
            )
            if isinstance(tg_res, dict) and tg_res.get("eligible"):
                telegram_activation = tg_res
        except Exception:
            telegram_activation = None

    return {
        "verified": True,
        "mode": settings.flw_active_mode,
        "membership": membership,
        "plan": plan,
        "telegram_activation": telegram_activation,
    }


@router.post("/webhook")
async def flutterwave_webhook(
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    verif_hash: str | None = Header(default=None, alias="verif-hash"),
) -> dict[str, str]:
    settings = request.app.state.settings
    supabase = request.app.state.supabase
    flutterwave = request.app.state.flutterwave

    configured_hash = settings.flw_webhook_hash
    if configured_hash:
        if not verif_hash or not secrets.compare_digest(verif_hash.strip(), configured_hash):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook signature.")
    elif settings.environment == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Flutterwave webhook secret hash must be configured in production.",
        )

    try:
        body = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed webhook JSON.") from exc

    data = body.get("data") if isinstance(body, dict) else None
    if not isinstance(data, dict) or not data.get("id"):
        response.status_code = status.HTTP_200_OK
        return {"status": "ignored"}

    if str(data.get("status") or "").lower() != "successful":
        response.status_code = status.HTTP_200_OK
        return {"status": "ignored"}

    tx = await flutterwave.verify_transaction(data["id"])
    await _activate_verified_transaction(
        supabase=supabase,
        settings=settings,
        tx=tx,
        background_tasks=background_tasks,
    )
    return {"status": "ok"}
