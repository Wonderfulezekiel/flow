import asyncio
import time
from typing import Any

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings


class SupabaseClient:
    """Persistent HTTP/2 async client for low-latency Supabase PostgREST queries."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.http = httpx.AsyncClient(
            base_url=settings.supabase_rest_url,
            http2=True,
            timeout=httpx.Timeout(10.0, connect=4.0),
            limits=httpx.Limits(max_connections=100, max_keepalive_connections=30, keepalive_expiry=60.0),
        )
        self._plans_cache: list[dict[str, Any]] = []
        self._plans_expires_at: float = 0.0
        self._plans_lock = asyncio.Lock()

    async def close(self) -> None:
        await self.http.aclose()

    def _headers(self, token: str | None = None, *, use_secret: bool = False, prefer: str | None = None) -> dict[str, str]:
        if use_secret:
            if not self.settings.supabase_secret_key:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="SUPABASE_SECRET_KEY is not configured in backend/.env.",
                )
            api_key = self.settings.supabase_secret_key
            bearer = self.settings.supabase_secret_key
        else:
            api_key = self.settings.supabase_publishable_key
            bearer = token or self.settings.supabase_publishable_key

        headers = {
            "apikey": api_key,
            "Authorization": f"Bearer {bearer}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        return headers

    async def request(
        self,
        method: str,
        path: str,
        *,
        token: str | None = None,
        use_secret: bool = False,
        params: dict[str, str] | None = None,
        json_body: Any = None,
        prefer: str | None = None,
    ) -> Any:
        if not self.settings.supabase_url or not self.settings.supabase_publishable_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase environment variables are missing in backend/.env.",
            )

        response = await self.http.request(
            method=method,
            url=path,
            headers=self._headers(token, use_secret=use_secret, prefer=prefer),
            params=params,
            json=json_body,
        )
        if response.status_code >= 400:
            detail = "Database request failed."
            try:
                payload = response.json()
                detail = payload.get("message") or payload.get("hint") or payload.get("error_description") or detail
            except Exception:
                pass
            mapped_status = response.status_code if 400 <= response.status_code < 500 else status.HTTP_502_BAD_GATEWAY
            raise HTTPException(status_code=mapped_status, detail=detail)

        if not response.content:
            return None
        return response.json()

    async def rpc(self, fn_name: str, payload: dict[str, Any]) -> Any:
        return await self.request(
            "POST",
            f"/rpc/{fn_name}",
            json_body=payload,
        )

    async def get_active_plans(self) -> list[dict[str, Any]]:
        now = time.monotonic()
        if self._plans_cache and now < self._plans_expires_at:
            return self._plans_cache

        async with self._plans_lock:
            now = time.monotonic()
            if self._plans_cache and now < self._plans_expires_at:
                return self._plans_cache

            plans = await self.request(
                "GET",
                "/plans",
                params={
                    "select": "slug,name,duration_label,duration_months,price_ngn,currency,sort_order",
                    "is_active": "eq.true",
                    "order": "sort_order.asc",
                },
            )
            if isinstance(plans, list):
                self._plans_cache = plans
                self._plans_expires_at = now + 120.0
                return plans
            return []
