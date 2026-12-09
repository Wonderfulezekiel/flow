import asyncio
from datetime import datetime, timezone
from html import escape
import logging
import time
from typing import Any

from app.core.config import Settings
from app.core.mail import send_gmail_notification
from app.core.supabase import SupabaseClient
from app.core.telegram import TelegramClient

logger = logging.getLogger(__name__)


def _format_expiry(iso_str: str | None) -> str:
    if not iso_str:
        return "Not scheduled"
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.strftime("%d %b %Y")
    except Exception:
        return iso_str


async def get_effective_target_chat_id(supabase: SupabaseClient, settings: Settings) -> tuple[str, dict[str, Any]]:
    state: dict[str, Any] = {}
    if settings.flow_db_rpc_secret:
        try:
            res = await supabase.rpc(
                "server_telegram_bot_state",
                {"p_secret": settings.flow_db_rpc_secret},
            )
            if isinstance(res, dict):
                state = res
        except Exception as exc:
            logger.warning("Failed reading telegram_bot_state: %s", exc)

    env_chat_id = settings.telegram_chat_id.strip()
    db_chat_id = str(state.get("target_chat_id") or "").strip()
    effective = env_chat_id or db_chat_id
    return effective, state


async def _record_detected_chat(
    supabase: SupabaseClient,
    settings: Settings,
    chat: dict[str, Any],
    *,
    auto_select_if_empty: bool = False,
    force_select: bool = False,
) -> bool:
    if not settings.flow_db_rpc_secret:
        return False

    chat_id = str(chat.get("id") or "").strip()
    chat_type = str(chat.get("type") or "").strip()
    chat_title = str(chat.get("title") or chat.get("username") or chat_id).strip()
    if not chat_id or chat_type == "private":
        return False

    current_id, _state = await get_effective_target_chat_id(supabase, settings)
    payload: dict[str, Any] = {
        "p_secret": settings.flow_db_rpc_secret,
        "p_detected_chat": {"id": chat_id, "title": chat_title, "type": chat_type},
    }
    if force_select or (auto_select_if_empty and not current_id):
        payload["p_target_chat_id"] = chat_id
        payload["p_target_chat_title"] = chat_title
        payload["p_target_chat_type"] = chat_type

    try:
        await supabase.rpc("server_telegram_bot_state", payload)
        return True
    except Exception as exc:
        logger.warning("Failed updating detected Telegram chat: %s", exc)
        return False


async def issue_invite_for_member(
    *,
    membership_id: int,
    user_id: str,
    tg_user_id: int,
    order_code: str,
    full_name: str,
    plan_name: str,
    duration_label: str,
    amount_ngn: int,
    expires_at: str | None,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
    notify_in_telegram: bool = True,
) -> str | None:
    """Create a 24h join-request-protected private invite link for a verified Telegram user."""
    target_chat_id, _ = await get_effective_target_chat_id(supabase, settings)
    if not target_chat_id or not settings.telegram_bot_token.strip():
        return None

    # A previous expiry may have removed the user but failed to unban them.
    # Repair that state before minting an invitation; otherwise renewal would
    # advertise an unusable link and leave the member locked out.
    unban_result = await telegram.call(
        "unbanChatMember",
        {"chat_id": target_chat_id, "user_id": tg_user_id, "only_if_banned": True},
        raise_on_error=False,
    )
    if not isinstance(unban_result, dict) or unban_result.get("ok") is not True:
        raise RuntimeError("Telegram could not clear the membership ban before issuing an invite.")

    expire_ts = int(time.time()) + 86400
    expire_iso = datetime.fromtimestamp(expire_ts, tz=timezone.utc).isoformat()
    invite_link = await telegram.create_chat_invite_link(
        target_chat_id,
        name=order_code or f"MEM-{membership_id}",
        expire_timestamp=expire_ts,
    )

    await supabase.rpc(
        "server_record_telegram_invite",
        {
            "p_secret": settings.flow_db_rpc_secret,
            "p_membership_id": int(membership_id),
            "p_user_id": str(user_id),
            "p_telegram_user_id": int(tg_user_id),
            "p_chat_id": str(target_chat_id),
            "p_invite_link": invite_link,
            "p_expires_at": expire_iso,
        },
    )

    if notify_in_telegram:
        await telegram.send_message(
            tg_user_id,
            "<b>Flow Community Access Verified</b>\n\n"
            f"Welcome, <b>{escape(full_name or 'Builder')}</b>.\n"
            f"Order ID: <code>{escape(order_code)}</code>\n"
            f"Plan: <b>{escape(plan_name)}</b> ({escape(duration_label)})\n"
            f"Amount: NGN {int(amount_ngn or 0):,}\n"
            f"Valid until: <b>{escape(_format_expiry(expires_at))}</b>\n\n"
            "Tap below to request entry. Do not share this link — it is locked strictly to your Telegram account.",
            reply_markup={"inline_keyboard": [[{"text": "Join Private Community", "url": invite_link}]]},
        )

    return invite_link


async def get_activation_payload_for_user(
    user_id: str,
    *,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
) -> dict[str, Any]:
    """Build dashboard activation state; auto-generates invite link if already claimed & chat ID exists."""
    res = await supabase.rpc(
        "server_mint_telegram_token",
        {
            "p_secret": settings.flow_db_rpc_secret,
            "p_user_id": user_id,
            "p_ttl_seconds": settings.telegram_token_ttl_seconds,
        },
    )
    if not isinstance(res, dict) or not res.get("eligible"):
        return {
            "eligible": False,
            "reason": res.get("reason") if isinstance(res, dict) else "Membership is not active.",
        }

    target_chat_id, _ = await get_effective_target_chat_id(supabase, settings)
    bot_chat_configured = bool(target_chat_id)
    res["bot_chat_configured"] = bot_chat_configured

    # Auto-issue missing invite link if user already clicked /start earlier before target_chat_id was saved!
    if (
        bot_chat_configured
        and res.get("telegram_linked")
        and res.get("telegram_user_id")
        and not res.get("invite_link")
        and res.get("invite_status") != "approved"
    ):
        try:
            overview = await supabase.rpc(
                "server_admin_overview",
                {"p_secret": settings.flow_db_rpc_secret},
            )
            members = (overview or {}).get("members") or []
            matched = next((m for m in members if m.get("id") == user_id), None)
            m = (matched or {}).get("membership") or {}
            if m.get("id"):
                new_link = await issue_invite_for_member(
                    membership_id=int(m["id"]),
                    user_id=user_id,
                    tg_user_id=int(res["telegram_user_id"]),
                    order_code=str(res.get("order_code") or m.get("order_code") or ""),
                    full_name=str((matched or {}).get("full_name") or "Builder"),
                    plan_name=str(res.get("plan_name") or m.get("plan_name") or "Membership"),
                    duration_label=str(m.get("duration_label") or ""),
                    amount_ngn=int(res.get("amount_ngn") or m.get("amount_ngn") or 0),
                    expires_at=res.get("expires_at"),
                    supabase=supabase,
                    telegram=telegram,
                    settings=settings,
                    notify_in_telegram=True,
                )
                if new_link:
                    res["invite_link"] = new_link
                    res["invite_status"] = "pending_join"
        except Exception as exc:
            logger.warning("Auto-issue missing Telegram invite failed: %s", exc)

    bot_username = settings.telegram_bot_username.lstrip("@").strip() or "flowcommunitybot"
    token = res.get("activation_token")
    res["bot_username"] = bot_username
    res["activation_url"] = f"https://t.me/{bot_username}?start={token}" if token else None
    return res


async def process_telegram_update(
    update: dict[str, Any],
    *,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
) -> None:
    """Process one Telegram Bot API update (works identically via Webhook or Polling)."""
    # 1. Track when the bot is added/promoted in a group or channel
    my_chat_member = update.get("my_chat_member")
    if isinstance(my_chat_member, dict):
        chat = my_chat_member.get("chat") or {}
        new_status = (my_chat_member.get("new_chat_member") or {}).get("status", "")
        if new_status in {"administrator", "member"}:
            await _record_detected_chat(
                supabase,
                settings,
                chat,
                auto_select_if_empty=(new_status == "administrator"),
            )
        return

    channel_post = update.get("channel_post")
    if isinstance(channel_post, dict) and isinstance(channel_post.get("chat"), dict):
        await _record_detected_chat(supabase, settings, channel_post["chat"], auto_select_if_empty=True)
        return

    # 2. Enforce single-user private invite binding on join requests
    join_req = update.get("chat_join_request")
    if isinstance(join_req, dict):
        await _handle_join_request(join_req, supabase=supabase, telegram=telegram, settings=settings)
        return

    # 3. Messages inside group/supergroup (auto-detect or explicit /bind command)
    message = update.get("message")
    if not isinstance(message, dict):
        return

    chat = message.get("chat") or {}
    chat_type = chat.get("type")
    text = str(message.get("text") or "").strip()

    if chat_type in {"group", "supergroup", "channel"}:
        is_bind = text.lower().startswith("/bind")
        recorded = await _record_detected_chat(
            supabase,
            settings,
            chat,
            auto_select_if_empty=True,
            force_select=is_bind,
        )
        if is_bind and recorded:
            await telegram.send_message(
                chat["id"],
                "<b>Flow Community Bot Linked</b>\n\nThis private chat is now registered for automatic paid member invites and expiry enforcement.",
            )
        return

    if chat_type != "private":
        return

    sender = message.get("from") or {}
    tg_user_id = sender.get("id")
    if not isinstance(tg_user_id, int):
        return

    # Support forwarding a message from a private channel/group directly to the bot to bind it easily!
    fwd_origin = message.get("forward_origin")
    if isinstance(fwd_origin, dict) and fwd_origin.get("type") == "channel" and isinstance(fwd_origin.get("chat"), dict):
        fchat = fwd_origin["chat"]
        ok = await _record_detected_chat(supabase, settings, fchat, auto_select_if_empty=True, force_select=True)
        if ok:
            await telegram.send_message(
                tg_user_id,
                f"<b>Private Channel Linked</b>\n\nChat <b>{escape(str(fchat.get('title') or fchat.get('id')))}</b> "
                f"(<code>{escape(str(fchat.get('id')))}</code>) has been saved.\n\n"
                "Make sure @flowcommunitybot is an Administrator in that channel with Invite Users & Ban Users enabled.",
            )
            return

    if not text:
        return

    tg_username = str(sender.get("username") or "").strip()
    tg_first_name = str(sender.get("first_name") or "").strip()

    if text.startswith("/start"):
        parts = text.split(maxsplit=1)
        token = parts[1].strip() if len(parts) > 1 else ""
        if token:
            await _handle_start_with_token(
                token=token,
                tg_user_id=tg_user_id,
                tg_username=tg_username,
                tg_first_name=tg_first_name,
                supabase=supabase,
                telegram=telegram,
                settings=settings,
            )
        else:
            await _send_welcome_menu(tg_user_id, supabase=supabase, telegram=telegram, settings=settings)
        return

    cmd = text.split()[0].lower().split("@")[0]
    if cmd == "/status":
        await _handle_status_command(tg_user_id, supabase=supabase, telegram=telegram, settings=settings)
    elif cmd == "/plans":
        await _handle_plans_command(tg_user_id, supabase=supabase, telegram=telegram, settings=settings)
    elif cmd == "/renew":
        dashboard_url = f"{settings.frontend_base_url.rstrip('/')}/dashboard"
        await telegram.send_message(
            tg_user_id,
            "<b>Renew Flow Membership</b>\n\n"
            "Open your dashboard below to select a plan and pay via Flutterwave.",
            reply_markup={"inline_keyboard": [[{"text": "Open Flow Dashboard", "url": dashboard_url}]]},
        )
    else:
        await _send_welcome_menu(tg_user_id, supabase=supabase, telegram=telegram, settings=settings)


async def _send_welcome_menu(
    tg_user_id: int,
    *,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
) -> None:
    dashboard_url = f"{settings.frontend_base_url.rstrip('/')}/dashboard"
    plans = await supabase.get_active_plans()
    plan_lines = "\n".join(
        f"• <b>{escape(p['name'])}</b> ({escape(p['duration_label'])}): NGN {int(p['price_ngn']):,}"
        for p in plans
    )
    await telegram.send_message(
        tg_user_id,
        "<b>Flow Community Access Bot</b>\n\n"
        "After registering and completing payment on our website, tap <b>Activate Telegram Membership</b> "
        "on your dashboard to unlock your private community invite.\n\n"
        f"<b>Membership Plans</b>\n{plan_lines}\n\n"
        "Commands: /status · /plans · /renew",
        reply_markup={"inline_keyboard": [[{"text": "Go to Member Dashboard", "url": dashboard_url}]]},
    )


async def _handle_plans_command(
    tg_user_id: int,
    *,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
) -> None:
    plans = await supabase.get_active_plans()
    register_url = f"{settings.frontend_base_url.rstrip('/')}/register"
    lines = "\n".join(
        f"• <b>{escape(p['name'])}</b> — {escape(p['duration_label'])} — <b>NGN {int(p['price_ngn']):,}</b>"
        for p in plans
    )
    await telegram.send_message(
        tg_user_id,
        "<b>Flow Community Membership Plans</b>\n\n"
        f"{lines}\n\n"
        "Membership activates automatically once Flutterwave confirms payment.",
        reply_markup={"inline_keyboard": [[{"text": "Register & Select Plan", "url": register_url}]]},
    )


async def _handle_status_command(
    tg_user_id: int,
    *,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
) -> None:
    dashboard_url = f"{settings.frontend_base_url.rstrip('/')}/dashboard"
    if not settings.flow_db_rpc_secret:
        return
    res = await supabase.rpc(
        "server_get_telegram_member_status",
        {"p_secret": settings.flow_db_rpc_secret, "p_telegram_user_id": tg_user_id},
    )
    if not isinstance(res, dict) or not res.get("found"):
        await telegram.send_message(
            tg_user_id,
            "No paid Flow membership is linked to this Telegram account yet.\n\n"
            "Open your dashboard after payment and click <b>Activate Telegram Membership</b>.",
            reply_markup={"inline_keyboard": [[{"text": "Open Flow Dashboard", "url": dashboard_url}]]},
        )
        return

    status_label = str(res.get("status") or "").replace("_", " ").title()
    await telegram.send_message(
        tg_user_id,
        f"<b>Flow Membership Status</b>\n\n"
        f"Member: <b>{escape(str(res.get('full_name') or ''))}</b>\n"
        f"Order ID: <code>{escape(str(res.get('order_code') or ''))}</code>\n"
        f"Plan: <b>{escape(str(res.get('plan_name') or ''))}</b> ({escape(str(res.get('duration_label') or ''))})\n"
        f"Amount: NGN {int(res.get('amount_ngn') or 0):,}\n"
        f"Status: <b>{escape(status_label)}</b>\n"
        f"Expires: <b>{escape(_format_expiry(res.get('expires_at')))}</b>",
        reply_markup={"inline_keyboard": [[{"text": "Open Flow Dashboard", "url": dashboard_url}]]},
    )


async def _handle_start_with_token(
    *,
    token: str,
    tg_user_id: int,
    tg_username: str,
    tg_first_name: str,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
) -> None:
    dashboard_url = f"{settings.frontend_base_url.rstrip('/')}/dashboard"
    claim_res = await supabase.rpc(
        "server_claim_telegram_token",
        {
            "p_secret": settings.flow_db_rpc_secret,
            "p_token": token,
            "p_telegram_user_id": tg_user_id,
            "p_telegram_username": tg_username,
            "p_telegram_first_name": tg_first_name,
        },
    )

    if not isinstance(claim_res, dict) or not claim_res.get("ok"):
        reason = claim_res.get("reason") if isinstance(claim_res, dict) else "invalid_token"
        if reason == "already_claimed_other":
            msg = (
                "<b>Activation Denied</b>\n\n"
                "This paid membership was already claimed by another Telegram account."
            )
        elif reason == "token_expired":
            msg = (
                "<b>Activation Link Expired</b>\n\n"
                "For your security, activation links expire after 15 minutes. "
                "Return to your dashboard to generate a fresh link."
            )
        elif reason == "membership_inactive":
            msg = (
                "<b>Membership Not Active</b>\n\n"
                "This membership is unpaid or expired. Please renew on your dashboard first."
            )
        else:
            msg = (
                "<b>Invalid Activation Link</b>\n\n"
                "Open your Flow dashboard and tap <b>Activate Telegram Membership</b> to generate a valid link."
            )
        await telegram.send_message(
            tg_user_id,
            msg,
            reply_markup={"inline_keyboard": [[{"text": "Open Flow Dashboard", "url": dashboard_url}]]},
        )
        return

    target_chat_id, _ = await get_effective_target_chat_id(supabase, settings)
    if not target_chat_id:
        await telegram.send_message(
            tg_user_id,
            "<b>Payment Verified &amp; Account Linked</b>\n\n"
            f"Order ID: <code>{escape(str(claim_res.get('order_code') or ''))}</code>\n"
            f"Plan: <b>{escape(str(claim_res.get('plan_name') or ''))}</b>\n\n"
            "The private Telegram group chat ID has not been linked yet by the admin. "
            "Once linked in /admin, your private invite link will be sent here and on your dashboard automatically.",
            reply_markup={"inline_keyboard": [[{"text": "Open Flow Dashboard", "url": dashboard_url}]]},
        )
        return

    try:
        await issue_invite_for_member(
            membership_id=int(claim_res["membership_id"]),
            user_id=str(claim_res["user_id"]),
            tg_user_id=tg_user_id,
            order_code=str(claim_res.get("order_code") or ""),
            full_name=str(claim_res.get("full_name") or "Builder"),
            plan_name=str(claim_res.get("plan_name") or "Membership"),
            duration_label=str(claim_res.get("duration_label") or ""),
            amount_ngn=int(claim_res.get("amount_ngn") or 0),
            expires_at=claim_res.get("expires_at"),
            supabase=supabase,
            telegram=telegram,
            settings=settings,
            notify_in_telegram=True,
        )
    except Exception as exc:
        logger.warning("Failed to create Telegram invite link: %s", exc)
        await telegram.send_message(
            tg_user_id,
            "<b>Could not create invite link yet</b>\n\n"
            "Make sure @flowcommunitybot has administrator permissions (Invite users) inside the private community chat, "
            "or contact support on WhatsApp.",
        )


async def _handle_join_request(
    join_req: dict[str, Any],
    *,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
) -> None:
    chat = join_req.get("chat") or {}
    chat_id = chat.get("id")
    applicant = join_req.get("from") or {}
    applicant_id = applicant.get("id")
    invite_obj = join_req.get("invite_link") or {}
    invite_link = str(invite_obj.get("invite_link") or "").strip()

    if not chat_id or not isinstance(applicant_id, int) or not invite_link:
        return

    res = await supabase.rpc(
        "server_resolve_join_request",
        {
            "p_secret": settings.flow_db_rpc_secret,
            "p_invite_link": invite_link,
            "p_telegram_user_id": applicant_id,
        },
    )

    if isinstance(res, dict) and res.get("approve"):
        await telegram.approve_chat_join_request(chat_id, applicant_id)
        await telegram.revoke_chat_invite_link(chat_id, invite_link)
        await telegram.send_message(
            applicant_id,
            "<b>Access Approved</b>\n\n"
            f"Welcome to <b>Flow Community</b>, {escape(str(res.get('full_name') or ''))}.\n"
            f"Your <b>{escape(str(res.get('plan_name') or ''))}</b> membership is active until "
            f"<b>{escape(_format_expiry(res.get('expires_at')))}</b>.",
        )
    else:
        await telegram.decline_chat_join_request(chat_id, applicant_id)
        reason = res.get("reason") if isinstance(res, dict) else "denied"
        if reason == "telegram_id_mismatch":
            await telegram.send_message(
                applicant_id,
                "<b>Join Request Declined</b>\n\n"
                "This invite link is bound to a different Telegram account and cannot be shared.",
            )
        else:
            await telegram.send_message(
                applicant_id,
                "<b>Join Request Declined</b>\n\n"
                "Your Flow membership is inactive or expired. Please renew on our website first.",
            )


async def _send_expiry_notifications(
    item: dict[str, Any],
    *,
    expired: bool,
    telegram: TelegramClient,
    settings: Settings,
) -> bool:
    """Try each delivery channel independently; only actual delivery counts."""
    dashboard_url = f"{settings.frontend_base_url.rstrip('/')}/dashboard"
    plan_name = str(item.get("plan_name") or item.get("plan_slug") or "Membership")
    exp_text = _format_expiry(item.get("expires_at"))
    if expired:
        text = (
            "<b>Membership Expired</b>\n\n"
            f"Your Flow Community <b>{escape(plan_name)}</b> plan has expired and your private group access has been paused.\n"
            "Tap below to renew anytime and unlock a fresh invitation."
        )
        subject = f"[Flow Community] Your {plan_name} membership has expired"
        body = (
            f"Hi {item.get('full_name', '')},\n\n"
            f"Your Flow Community {plan_name} subscription has expired and your Telegram access was paused.\n"
            f"You can renew anytime from your dashboard to regain access:\n{dashboard_url}\n"
        )
    else:
        text = (
            "<b>Renewal Reminder</b>\n\n"
            f"Your Flow Community <b>{escape(plan_name)}</b> membership expires on <b>{escape(exp_text)}</b>.\n"
            "Renew before expiry to avoid automatic removal from the private community."
        )
        subject = f"[Flow Community] Your {plan_name} membership expires on {exp_text}"
        body = (
            f"Hi {item.get('full_name', '')},\n\n"
            f"Your Flow Community {plan_name} subscription expires on {exp_text}.\n"
            f"Renew via Flutterwave on your dashboard to keep uninterrupted access:\n{dashboard_url}\n"
        )

    delivered = False
    if item.get("telegram_user_id") and settings.telegram_bot_token.strip():
        try:
            result = await telegram.send_message(
                int(item["telegram_user_id"]),
                text,
                reply_markup={"inline_keyboard": [[{
                    "text": "Renew & Rejoin" if expired else "Renew Subscription", "url": dashboard_url,
                }]]},
            )
            delivered = isinstance(result, dict) and result.get("ok") is True
        except Exception as exc:
            logger.warning("Expiry Telegram notification failed for %s: %s", item.get("membership_id"), exc)
    if item.get("email"):
        try:
            email_sent = await asyncio.to_thread(
                send_gmail_notification, settings,
                to_email=str(item["email"]), subject=subject, body=body,
            )
            delivered = email_sent is True or delivered
        except Exception as exc:
            logger.warning("Expiry email notification failed for %s: %s", item.get("membership_id"), exc)
    return delivered


async def _restore_renewed_invite(
    item: dict[str, Any], *, supabase: SupabaseClient, telegram: TelegramClient, settings: Settings,
) -> None:
    """A renewal racing a completed kick needs a fresh invite, not an expiry mark."""
    if not item.get("user_id"):
        return
    try:
        await get_activation_payload_for_user(
            str(item["user_id"]), supabase=supabase, telegram=telegram, settings=settings,
        )
    except Exception as exc:
        logger.warning("Renewed Telegram invite recovery failed for %s: %s", item.get("membership_id"), exc)


async def run_expiry_sweep(
    *,
    supabase: SupabaseClient,
    telegram: TelegramClient,
    settings: Settings,
) -> dict[str, int]:
    """Warn expiring members and retry outstanding removals without blocking others."""
    counts = {"warnings_sent": 0, "expired_removed": 0}
    if not settings.flow_db_rpc_secret:
        return counts

    try:
        data = await supabase.rpc(
            "server_collect_expiry_actions",
            {"p_secret": settings.flow_db_rpc_secret,
             "p_warning_hours": settings.telegram_expiry_warning_hours},
        )
    except Exception as exc:
        logger.warning("Expiry action collection failed: %s", exc)
        return counts
    if not isinstance(data, dict):
        return counts
    target_chat_id, _ = await get_effective_target_chat_id(supabase, settings)

    for item in data.get("warnings") or []:
        try:
            if not item.get("expires_at"):
                continue
            if not await _send_expiry_notifications(item, expired=False, telegram=telegram, settings=settings):
                continue
            marked = await supabase.rpc(
                "server_mark_expiry_result",
                {"p_secret": settings.flow_db_rpc_secret,
                 "p_membership_id": int(item["membership_id"]), "p_action": "warned",
                 "p_expected_expires_at": item["expires_at"]},
            )
            if marked is True:
                counts["warnings_sent"] += 1
        except Exception as exc:
            logger.warning("Expiry warning failed for %s: %s", item.get("membership_id"), exc)

    for item in data.get("expired") or []:
        try:
            if not item.get("expires_at"):
                continue
            guard = {"p_secret": settings.flow_db_rpc_secret,
                     "p_membership_id": int(item["membership_id"]),
                     "p_expected_expires_at": item["expires_at"]}
            tg_id = item.get("telegram_user_id")
            if tg_id and (not target_chat_id or not settings.telegram_bot_token.strip()):
                # Configuration failures must remain outstanding for later retries.
                continue
            # Re-fetch immediately before any destructive API action: a collected
            # row may already have been renewed by the time this member is reached.
            if await supabase.rpc("server_expiry_action_current", guard) is not True:
                continue
            if tg_id:
                result = await telegram.kick_chat_member(target_chat_id, int(tg_id))
                if await supabase.rpc(
                    "server_expiry_action_current", {**guard, "p_recover_removed": True},
                ) is not True:
                    # A renewal racing the kick needs fresh activation. The mint
                    # RPC checks eligibility, so duplicate sweeps cannot invite
                    # a still-expired member back into the community.
                    if not isinstance(result, dict) or result.get("ok") is not True:
                        await telegram.call(
                            "unbanChatMember",
                            {"chat_id": target_chat_id, "user_id": int(tg_id), "only_if_banned": True},
                            raise_on_error=False,
                        )
                    await _restore_renewed_invite(item, supabase=supabase, telegram=telegram, settings=settings)
                    continue
                if not isinstance(result, dict) or result.get("ok") is not True:
                    continue
            marked = await supabase.rpc(
                "server_mark_expiry_result", {**guard, "p_action": "expired"},
            )
            if marked is not True:
                if tg_id:
                    await supabase.rpc(
                        "server_expiry_action_current", {**guard, "p_recover_removed": True},
                    )
                    await _restore_renewed_invite(item, supabase=supabase, telegram=telegram, settings=settings)
                continue
            counts["expired_removed"] += 1
            # Failed DM/email must never undo removal or stop another member.
            await _send_expiry_notifications(item, expired=True, telegram=telegram, settings=settings)
        except Exception as exc:
            logger.warning("Expiry removal failed for %s: %s", item.get("membership_id"), exc)

    try:
        await supabase.rpc(
            "server_telegram_bot_state",
            {"p_secret": settings.flow_db_rpc_secret, "p_mark_sweep": True},
        )
    except Exception as exc:
        logger.warning("Expiry sweep heartbeat failed: %s", exc)
    return counts
