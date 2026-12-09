import asyncio
from typing import Any

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings


class TelegramClient:
    """Resilient async HTTP/1.1 client for Telegram Bot API (avoids h2 RECV_WINDOW_UPDATE drops on long-polls)."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._lock = asyncio.Lock()
        self.http = self._build_client()

    def _build_client(self) -> httpx.AsyncClient:
        # Telegram long-polling frequently closes idle keepalive sockets; HTTP/1.1 handles restarts cleanly.
        return httpx.AsyncClient(
            http2=False,
            timeout=httpx.Timeout(35.0, connect=8.0),
            limits=httpx.Limits(max_connections=30, max_keepalive_connections=5, keepalive_expiry=15.0),
        )

    async def reset_client(self) -> None:
        async with self._lock:
            old = self.http
            self.http = self._build_client()
            await old.aclose()

    async def close(self) -> None:
        await self.http.aclose()

    def _api_url(self, method: str) -> str:
        token = self.settings.telegram_bot_token.strip()
        if not token:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="TELEGRAM_BOT_TOKEN is not configured in backend/.env.",
            )
        return f"https://api.telegram.org/bot{token}/{method}"

    async def call(self, method: str, payload: dict[str, Any] | None = None, *, raise_on_error: bool = True) -> dict[str, Any]:
        url = self._api_url(method)
        response: httpx.Response | None = None
        for attempt in range(2):
            try:
                response = await self.http.post(url, json=payload or {})
                break
            except (httpx.TransportError, RuntimeError) as exc:
                if attempt == 0:
                    await self.reset_client()
                    continue
                if raise_on_error:
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail=f"Telegram network error during {method}: {exc}",
                    ) from exc
                return {"ok": False, "description": str(exc)}

        assert response is not None
        try:
            body = response.json()
        except Exception:
            body = {"ok": False, "description": response.text}

        if not body.get("ok") and raise_on_error:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=body.get("description") or f"Telegram API {method} failed.",
            )
        return body

    async def get_me(self) -> dict[str, Any]:
        res = await self.call("getMe", raise_on_error=False)
        return res.get("result") or {}

    async def get_webhook_info(self) -> dict[str, Any]:
        res = await self.call("getWebhookInfo", raise_on_error=False)
        return res.get("result") or {}

    async def get_chat(self, chat_id: int | str) -> dict[str, Any]:
        res = await self.call("getChat", {"chat_id": chat_id}, raise_on_error=False)
        return res.get("result") or {}

    async def get_updates(self, offset: int | None = None, timeout: int = 20) -> list[dict[str, Any]]:
        payload: dict[str, Any] = {
            "timeout": timeout,
            "allowed_updates": ["message", "chat_join_request", "my_chat_member", "channel_post"],
        }
        if offset is not None:
            payload["offset"] = offset
        res = await self.call("getUpdates", payload, raise_on_error=False)
        if not res.get("ok"):
            return []
        return res.get("result") or []

    async def set_webhook(self, url: str, secret_token: str = "") -> dict[str, Any]:
        payload: dict[str, Any] = {
            "url": url,
            "allowed_updates": ["message", "chat_join_request", "my_chat_member", "channel_post"],
        }
        if secret_token:
            payload["secret_token"] = secret_token
        return await self.call("setWebhook", payload)

    async def delete_webhook(self, drop_pending_updates: bool = False) -> dict[str, Any]:
        return await self.call("deleteWebhook", {"drop_pending_updates": drop_pending_updates})

    async def send_message(
        self,
        chat_id: int | str,
        text: str,
        *,
        reply_markup: dict[str, Any] | None = None,
        parse_mode: str = "HTML",
        raise_on_error: bool = False,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "chat_id": chat_id,
            "text": text,
            "parse_mode": parse_mode,
            "disable_web_page_preview": True,
        }
        if reply_markup:
            payload["reply_markup"] = reply_markup
        return await self.call("sendMessage", payload, raise_on_error=raise_on_error)

    async def create_chat_invite_link(
        self,
        chat_id: int | str,
        *,
        name: str,
        expire_timestamp: int,
    ) -> str:
        res = await self.call(
            "createChatInviteLink",
            {
                "chat_id": chat_id,
                "name": name[:32],
                "creates_join_request": True,
                "expire_date": expire_timestamp,
            },
        )
        link = ((res.get("result") or {}).get("invite_link") or "").strip()
        if not link:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Telegram did not return an invite link.",
            )
        return link

    async def approve_chat_join_request(self, chat_id: int | str, user_id: int) -> dict[str, Any]:
        return await self.call(
            "approveChatJoinRequest",
            {"chat_id": chat_id, "user_id": user_id},
            raise_on_error=False,
        )

    async def decline_chat_join_request(self, chat_id: int | str, user_id: int) -> dict[str, Any]:
        return await self.call(
            "declineChatJoinRequest",
            {"chat_id": chat_id, "user_id": user_id},
            raise_on_error=False,
        )

    async def revoke_chat_invite_link(self, chat_id: int | str, invite_link: str) -> dict[str, Any]:
        return await self.call(
            "revokeChatInviteLink",
            {"chat_id": chat_id, "invite_link": invite_link},
            raise_on_error=False,
        )

    async def kick_chat_member(self, chat_id: int | str, user_id: int) -> dict[str, Any]:
        """Remove a user when expired and unban immediately so they can renew and rejoin later."""
        ban_res = await self.call(
            "banChatMember",
            {"chat_id": chat_id, "user_id": user_id},
            raise_on_error=False,
        )
        if not ban_res.get("ok"):
            return ban_res
        # Treat unban failure as incomplete removal: the next sweep must retry so
        # a renewed member is never left permanently banned from the community.
        return await self.call(
            "unbanChatMember",
            {"chat_id": chat_id, "user_id": user_id, "only_if_banned": True},
            raise_on_error=False,
        )
