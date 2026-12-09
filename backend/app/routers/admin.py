import asyncio
from html import escape
import secrets
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status

from app.core.config import Settings, get_settings
from app.schemas import (
    AdminBotConfigRequest,
    AdminBotMessageRequest,
    AdminBotWebhookRequest,
    AdminMembershipUpdateRequest,
)
from app.services.telegram_service import (
    get_effective_target_chat_id,
    issue_invite_for_member,
    run_expiry_sweep,
)

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])


def _verify_admin_access(
    x_admin_token: Annotated[str | None, Header()] = None,
    settings: Settings = Depends(get_settings),
) -> None:
    if settings.admin_access_token:
        if not x_admin_token or not secrets.compare_digest(x_admin_token, settings.admin_access_token):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Valid X-Admin-Token header is required.",
            )
    elif settings.environment == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ADMIN_ACCESS_TOKEN must be configured in production.",
        )


@router.get("/overview")
async def get_admin_overview(
    request: Request,
    response: Response,
    _: None = Depends(_verify_admin_access),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    settings = request.app.state.settings
    supabase = request.app.state.supabase
    telegram = request.app.state.telegram

    if not settings.flow_db_rpc_secret:
        return {"configured": False, "members": [], "message": "FLOW_DB_RPC_SECRET missing."}

    overview_coro = supabase.rpc("server_admin_overview", {"p_secret": settings.flow_db_rpc_secret})
    if settings.telegram_bot_token:
        overview, bot_me, webhook_info = await asyncio.gather(
            overview_coro,
            telegram.get_me(),
            telegram.get_webhook_info(),
        )
    else:
        overview = await overview_coro
        bot_me, webhook_info = {}, {}

    if not isinstance(overview, dict):
        overview = {"configured": False, "members": []}

    bot_state = overview.get("bot_state") or {}
    effective_chat_id = settings.telegram_chat_id.strip() or str(bot_state.get("target_chat_id") or "").strip()

    overview["flw_mode"] = settings.flw_active_mode
    overview["bot_status"] = {
        "configured": bool(settings.telegram_bot_token.strip()),
        "username": bot_me.get("username") or settings.telegram_bot_username,
        "first_name": bot_me.get("first_name") or "flowbot",
        "bot_id": bot_me.get("id"),
        "mode": settings.telegram_mode,
        "webhook_url": webhook_info.get("url") or "",
        "pending_update_count": webhook_info.get("pending_update_count", 0),
        "target_chat_id": effective_chat_id,
        "target_chat_title": bot_state.get("target_chat_title") or "",
        "target_chat_type": bot_state.get("target_chat_type") or "",
        "detected_chats": bot_state.get("detected_chats") or [],
        "last_expiry_sweep_at": bot_state.get("last_expiry_sweep_at"),
        "expiry_warning_hours": settings.telegram_expiry_warning_hours,
    }
    return overview


@router.get("/members")
async def list_admin_members(
    request: Request,
    response: Response,
    _: None = Depends(_verify_admin_access),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    settings = request.app.state.settings
    supabase = request.app.state.supabase

    if settings.flow_db_rpc_secret:
        members = await supabase.rpc(
            "server_list_admin_members",
            {"p_secret": settings.flow_db_rpc_secret},
        )
        return {"configured": True, "members": members if isinstance(members, list) else []}

    return {"configured": False, "members": []}


@router.patch("/members/{membership_id}")
async def update_member_status(
    membership_id: int,
    payload: AdminMembershipUpdateRequest,
    request: Request,
    _: None = Depends(_verify_admin_access),
) -> dict[str, Any]:
    settings = request.app.state.settings
    supabase = request.app.state.supabase

    if not settings.flow_db_rpc_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="FLOW_DB_RPC_SECRET is not configured.",
        )

    rows = await supabase.rpc(
        "server_update_member_status",
        {
            "p_secret": settings.flow_db_rpc_secret,
            "p_membership_id": membership_id,
            "p_status": payload.status,
        },
    )
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Membership record not found.")

    return {"membership": rows[0] if isinstance(rows, list) else rows}


@router.post("/members/{membership_id}/kick")
async def kick_member_from_telegram(
    membership_id: int,
    request: Request,
    _: None = Depends(_verify_admin_access),
) -> dict[str, Any]:
    settings = request.app.state.settings
    supabase = request.app.state.supabase
    telegram = request.app.state.telegram

    overview = await supabase.rpc("server_admin_overview", {"p_secret": settings.flow_db_rpc_secret})
    members = (overview or {}).get("members") or []
    target_member = next(
        (m for m in members if (m.get("membership") or {}).get("id") == membership_id),
        None,
    )
    if not target_member:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Membership not found.")

    tg_user_id = (target_member.get("membership") or {}).get("telegram_user_id")
    target_chat_id, _ = await get_effective_target_chat_id(supabase, settings)
    kicked = False

    if tg_user_id and target_chat_id and settings.telegram_bot_token:
        res = await telegram.kick_chat_member(target_chat_id, int(tg_user_id))
        kicked = bool(res.get("ok"))
        await telegram.send_message(
            int(tg_user_id),
            "<b>Access Removed</b>\n\nYour Flow Community subscription has been deactivated. "
            "Visit your dashboard to renew anytime.",
        )

    await supabase.rpc(
        "server_mark_expiry_result",
        {"p_secret": settings.flow_db_rpc_secret, "p_membership_id": membership_id, "p_action": "expired"},
    )
    return {"ok": True, "kicked_from_telegram": kicked}


@router.post("/bot/config")
async def configure_telegram_bot_chat(
    payload: AdminBotConfigRequest,
    request: Request,
    _: None = Depends(_verify_admin_access),
) -> dict[str, Any]:
    settings = request.app.state.settings
    supabase = request.app.state.supabase
    telegram = request.app.state.telegram

    chat_id = payload.target_chat_id.strip()
    title = payload.target_chat_title.strip()
    chat_type = payload.target_chat_type.strip()

    test_ok = None
    test_error = ""
    if payload.send_test_message and settings.telegram_bot_token:
        res = await telegram.send_message(
            chat_id,
            "<b>Flow Community Bot Connected</b>\n\nMember access verification and automated expiry enforcement are active for this chat.",
        )
        test_ok = bool(res.get("ok"))
        if not test_ok:
            test_error = str(res.get("description") or "Could not post test message to chat.")

    state = await supabase.rpc(
        "server_telegram_bot_state",
        {
            "p_secret": settings.flow_db_rpc_secret,
            "p_target_chat_id": chat_id,
            "p_target_chat_title": title or chat_id,
            "p_target_chat_type": chat_type or "group",
        },
    )

    # Automatically issue invite links to any active linked members waiting without an invite
    invites_issued = 0
    if settings.telegram_bot_token and test_ok is not False:
        try:
            overview = await supabase.rpc("server_admin_overview", {"p_secret": settings.flow_db_rpc_secret})
            for member in (overview or {}).get("members") or []:
                m = member.get("membership") or {}
                if (
                    m.get("status") == "active"
                    and m.get("telegram_user_id")
                    and not m.get("invite_link")
                    and m.get("invite_status") != "approved"
                ):
                    link = await issue_invite_for_member(
                        membership_id=int(m["id"]),
                        user_id=str(member["id"]),
                        tg_user_id=int(m["telegram_user_id"]),
                        order_code=str(m.get("order_code") or ""),
                        full_name=str(member.get("full_name") or "Builder"),
                        plan_name=str(m.get("plan_name") or m.get("plan_slug") or "Membership"),
                        duration_label=str(m.get("duration_label") or ""),
                        amount_ngn=int(m.get("amount_ngn") or 0),
                        expires_at=m.get("expires_at"),
                        supabase=supabase,
                        telegram=telegram,
                        settings=settings,
                        notify_in_telegram=True,
                    )
                    if link:
                        invites_issued += 1
        except Exception:
            pass

    return {"ok": True, "state": state, "test_ok": test_ok, "test_error": test_error, "invites_issued": invites_issued}


@router.post("/bot/webhook")
async def manage_telegram_webhook(
    payload: AdminBotWebhookRequest,
    request: Request,
    _: None = Depends(_verify_admin_access),
) -> dict[str, Any]:
    settings = request.app.state.settings
    telegram = request.app.state.telegram

    if payload.action == "delete":
        res = await telegram.delete_webhook(drop_pending_updates=False)
        return {"ok": bool(res.get("ok")), "result": res}

    if settings.environment.strip().lower() == "production":
        if not settings.telegram_webhook_secret.strip():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Set TELEGRAM_WEBHOOK_SECRET in Render before registering the webhook.",
            )
        if settings.telegram_mode.strip().lower() != "webhook":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Set TELEGRAM_MODE=webhook in Render before registering the webhook.",
            )

    url = payload.webhook_url.strip()
    if not url.startswith("https://"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telegram requires a public HTTPS URL for webhooks (e.g. https://api.yourdomain.com/api/v1/telegram/webhook).",
        )
    res = await telegram.set_webhook(url, settings.telegram_webhook_secret.strip())
    return {"ok": bool(res.get("ok")), "result": res}


@router.post("/bot/message")
async def send_bot_message(
    payload: AdminBotMessageRequest,
    request: Request,
    _: None = Depends(_verify_admin_access),
) -> dict[str, Any]:
    settings = request.app.state.settings
    supabase = request.app.state.supabase
    telegram = request.app.state.telegram

    safe_html = escape(payload.text.strip())
    if payload.telegram_user_id:
        res = await telegram.send_message(payload.telegram_user_id, safe_html, raise_on_error=True)
        return {"ok": True, "sent": 1, "result": res}

    overview = await supabase.rpc("server_admin_overview", {"p_secret": settings.flow_db_rpc_secret})
    members = (overview or {}).get("members") or []
    sent = 0
    seen_ids: set[int] = set()
    for m in members:
        membership = m.get("membership") or {}
        tg_id = membership.get("telegram_user_id")
        if membership.get("status") == "active" and isinstance(tg_id, int) and tg_id not in seen_ids:
            seen_ids.add(tg_id)
            res = await telegram.send_message(tg_id, safe_html)
            if res.get("ok"):
                sent += 1
    return {"ok": True, "sent": sent}


@router.post("/bot/expiry-sweep")
async def trigger_expiry_sweep(
    request: Request,
    _: None = Depends(_verify_admin_access),
) -> dict[str, int]:
    settings = request.app.state.settings
    supabase = request.app.state.supabase
    telegram = request.app.state.telegram
    return await run_expiry_sweep(supabase=supabase, telegram=telegram, settings=settings)
