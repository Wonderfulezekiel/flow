import asyncio
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status

from app.core.mail import send_gmail_notification
from app.core.security import AuthUser, verify_supabase_token
from app.schemas import OnboardingRequest, PaymentNoticeRequest, PlanChangeRequest, ProfileUpdateRequest
from app.services.telegram_service import get_activation_payload_for_user

router = APIRouter(prefix="/api/v1/members", tags=["members"])


def _find_plan(plans: list[dict[str, Any]], slug: str) -> dict[str, Any]:
    for plan in plans:
        if plan.get("slug") == slug:
            return plan
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected membership plan is unavailable.")


@router.get("/me")
async def get_member_me(
    request: Request,
    response: Response,
    user: AuthUser = Depends(verify_supabase_token),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    supabase = request.app.state.supabase
    settings = request.app.state.settings

    profiles, memberships, plans = await asyncio.gather(
        supabase.request(
            "GET",
            "/profiles",
            token=user.access_token,
            params={
                "select": "id,full_name,email,whatsapp_phone,created_at,updated_at",
                "id": f"eq.{user.user_id}",
                "limit": "1",
            },
        ),
        supabase.request(
            "GET",
            "/memberships",
            token=user.access_token,
            params={
                "select": "id,user_id,order_code,plan_slug,status,amount_ngn,payment_provider,payment_reference,paid_at,activated_at,expires_at,created_at,updated_at",
                "user_id": f"eq.{user.user_id}",
                "order": "created_at.desc",
                "limit": "1",
            },
        ),
        supabase.get_active_plans(),
    )

    profile = profiles[0] if isinstance(profiles, list) and profiles else None
    membership = memberships[0] if isinstance(memberships, list) and memberships else None
    server_now = datetime.now(timezone.utc)
    expires_at = membership.get("expires_at") if membership else None
    expiry = None
    if expires_at:
        try:
            expiry = datetime.fromisoformat(str(expires_at).replace("Z", "+00:00"))
            expiry = expiry.replace(tzinfo=timezone.utc) if expiry.tzinfo is None else expiry.astimezone(timezone.utc)
        except (TypeError, ValueError):
            expiry = None
    is_expired = bool(membership and (
        membership.get("status") == "expired" or
        (membership.get("status") == "active" and expiry is not None and expiry <= server_now)
    ))
    if membership and membership.get("status") == "active" and is_expired:
        membership = {**membership, "status": "expired"}
    warning_hours = settings.telegram_expiry_warning_hours
    renewal = {
        "warning_hours": warning_hours,
        "expires_soon": bool(membership and membership.get("status") == "active" and expiry is not None
                             and 0 < (expiry - server_now).total_seconds() <= warning_hours * 3600),
        "is_expired": is_expired,
        "expires_at": expires_at,
        "server_now": server_now.isoformat(),
    }
    current_plan = next((p for p in plans if membership and p.get("slug") == membership.get("plan_slug")), None)

    telegram_activation: dict[str, Any] | None = None
    if membership and membership.get("status") == "active" and settings.flow_db_rpc_secret:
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
        "user": {"id": user.user_id, "email": user.email},
        "profile": profile,
        "membership": membership,
        "plan": current_plan,
        "plans": plans,
        "telegram_activation": telegram_activation,
        "renewal": renewal,
    }


@router.post("/onboarding", status_code=status.HTTP_201_CREATED)
async def complete_onboarding(
    payload: OnboardingRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    user: AuthUser = Depends(verify_supabase_token),
) -> dict[str, Any]:
    supabase = request.app.state.supabase
    settings = request.app.state.settings

    plans = await supabase.get_active_plans()
    selected_plan = _find_plan(plans, payload.plan_slug)

    profile_rows = await supabase.request(
        "POST",
        "/profiles",
        token=user.access_token,
        params={"on_conflict": "id"},
        prefer="resolution=merge-duplicates,return=representation",
        json_body={
            "id": user.user_id,
            "full_name": payload.full_name,
            "email": user.email,
            "whatsapp_phone": payload.whatsapp_phone,
        },
    )
    profile = profile_rows[0] if isinstance(profile_rows, list) and profile_rows else None

    existing = await supabase.request(
        "GET",
        "/memberships",
        token=user.access_token,
        params={
            "select": "id,user_id,plan_slug,status,amount_ngn,payment_provider,payment_reference,paid_at,activated_at,expires_at,created_at,updated_at",
            "user_id": f"eq.{user.user_id}",
            "order": "created_at.desc",
            "limit": "1",
        },
    )
    current = existing[0] if isinstance(existing, list) and existing else None
    created_new = False

    if current and current.get("status") in {"payment_submitted", "active"}:
        membership = current
    elif current and current.get("status") == "pending_payment":
        if current.get("plan_slug") != selected_plan["slug"]:
            updated = await supabase.request(
                "PATCH",
                "/memberships",
                token=user.access_token,
                params={"id": f"eq.{current['id']}"},
                prefer="return=representation",
                json_body={
                    "plan_slug": selected_plan["slug"],
                    "amount_ngn": selected_plan["price_ngn"],
                },
            )
            membership = updated[0] if isinstance(updated, list) and updated else current
        else:
            membership = current
    else:
        inserted = await supabase.request(
            "POST",
            "/memberships",
            token=user.access_token,
            prefer="return=representation",
            json_body={
                "user_id": user.user_id,
                "plan_slug": selected_plan["slug"],
                "status": "pending_payment",
                "amount_ngn": selected_plan["price_ngn"],
            },
        )
        membership = inserted[0] if isinstance(inserted, list) and inserted else None
        created_new = True

    if created_new:
        background_tasks.add_task(
            send_gmail_notification,
            settings,
            subject=f"[Flow Community] New signup: {payload.full_name} ({selected_plan['name']})",
            body=(
                "A new member registered for Flow Community.\n\n"
                f"Name: {payload.full_name}\n"
                f"Email: {user.email}\n"
                f"WhatsApp: {payload.whatsapp_phone}\n"
                f"Plan: {selected_plan['name']} ({selected_plan['duration_label']})\n"
                f"Amount: NGN {selected_plan['price_ngn']:,}\n"
                "Status: pending_payment\n"
            ),
        )

    return {
        "profile": profile,
        "membership": membership,
        "plan": selected_plan,
    }


@router.patch("/profile")
async def update_profile(
    payload: ProfileUpdateRequest,
    request: Request,
    user: AuthUser = Depends(verify_supabase_token),
) -> dict[str, Any]:
    supabase = request.app.state.supabase
    rows = await supabase.request(
        "PATCH",
        "/profiles",
        token=user.access_token,
        params={"id": f"eq.{user.user_id}"},
        prefer="return=representation",
        json_body={
            "full_name": payload.full_name,
            "whatsapp_phone": payload.whatsapp_phone,
        },
    )
    profile = rows[0] if isinstance(rows, list) and rows else None
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")
    return {"profile": profile}


@router.patch("/plan")
async def change_pending_plan(
    payload: PlanChangeRequest,
    request: Request,
    user: AuthUser = Depends(verify_supabase_token),
) -> dict[str, Any]:
    supabase = request.app.state.supabase
    plans, existing = await asyncio.gather(
        supabase.get_active_plans(),
        supabase.request(
            "GET",
            "/memberships",
            token=user.access_token,
            params={
                "select": "id,status,plan_slug,amount_ngn",
                "user_id": f"eq.{user.user_id}",
                "order": "created_at.desc",
                "limit": "1",
            },
        ),
    )
    selected_plan = _find_plan(plans, payload.plan_slug)
    current = existing[0] if isinstance(existing, list) and existing else None

    if not current:
        inserted = await supabase.request(
            "POST",
            "/memberships",
            token=user.access_token,
            prefer="return=representation",
            json_body={
                "user_id": user.user_id,
                "plan_slug": selected_plan["slug"],
                "status": "pending_payment",
                "amount_ngn": selected_plan["price_ngn"],
            },
        )
        return {"membership": inserted[0], "plan": selected_plan}

    if current.get("status") != "pending_payment":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Plan changes are only available before payment confirmation.",
        )

    updated = await supabase.request(
        "PATCH",
        "/memberships",
        token=user.access_token,
        params={"id": f"eq.{current['id']}"},
        prefer="return=representation",
        json_body={
            "plan_slug": selected_plan["slug"],
            "amount_ngn": selected_plan["price_ngn"],
        },
    )
    return {"membership": updated[0], "plan": selected_plan}


@router.post("/payment-notice")
async def submit_payment_notice(
    payload: PaymentNoticeRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    user: AuthUser = Depends(verify_supabase_token),
) -> dict[str, Any]:
    supabase = request.app.state.supabase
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
                "select": "id,user_id,plan_slug,status,amount_ngn,payment_provider,payment_reference,paid_at,activated_at,expires_at,created_at,updated_at",
                "user_id": f"eq.{user.user_id}",
                "order": "created_at.desc",
                "limit": "1",
            },
        ),
        supabase.get_active_plans(),
    )

    profile = profiles[0] if isinstance(profiles, list) and profiles else None
    current = memberships[0] if isinstance(memberships, list) and memberships else None
    now_iso = datetime.now(timezone.utc).isoformat()

    if current and current.get("status") in {"payment_submitted", "active"}:
        plan = _find_plan(plans, current["plan_slug"])
        return {"membership": current, "plan": plan}

    target_slug = payload.plan_slug or (current.get("plan_slug") if current else "monthly")
    selected_plan = _find_plan(plans, target_slug)

    if current and current.get("status") == "pending_payment":
        updated = await supabase.request(
            "PATCH",
            "/memberships",
            token=user.access_token,
            params={"id": f"eq.{current['id']}"},
            prefer="return=representation",
            json_body={
                "plan_slug": selected_plan["slug"],
                "amount_ngn": selected_plan["price_ngn"],
                "status": "payment_submitted",
                "payment_provider": "manual_notice",
                "payment_reference": payload.payment_reference,
                "paid_at": now_iso,
            },
        )
        membership = updated[0] if isinstance(updated, list) and updated else current
    else:
        inserted = await supabase.request(
            "POST",
            "/memberships",
            token=user.access_token,
            prefer="return=representation",
            json_body={
                "user_id": user.user_id,
                "plan_slug": selected_plan["slug"],
                "amount_ngn": selected_plan["price_ngn"],
                "status": "payment_submitted",
                "payment_provider": "manual_notice",
                "payment_reference": payload.payment_reference,
                "paid_at": now_iso,
            },
        )
        membership = inserted[0] if isinstance(inserted, list) and inserted else None

    member_name = profile.get("full_name") if profile else user.email
    member_whatsapp = profile.get("whatsapp_phone") if profile else "Not provided"
    reference_line = f"Reference: {payload.payment_reference}\n" if payload.payment_reference else ""

    background_tasks.add_task(
        send_gmail_notification,
        settings,
        subject=f"[Flow Community] Payment submitted: {member_name} ({selected_plan['name']})",
        body=(
            "A member has confirmed payment and is waiting to join the community.\n\n"
            f"Name: {member_name}\n"
            f"Email: {user.email}\n"
            f"WhatsApp: {member_whatsapp}\n"
            f"Plan: {selected_plan['name']} ({selected_plan['duration_label']})\n"
            f"Amount: NGN {selected_plan['price_ngn']:,}\n"
            f"{reference_line}"
            "Action: Verify transfer and reach out on WhatsApp or email to onboard them.\n"
        ),
    )

    return {"membership": membership, "plan": selected_plan}
