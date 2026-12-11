from typing import Any, Literal

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings


class FlutterwaveClient:
    """Persistent async HTTP/2 client for Flutterwave V3 standard payments & verification."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.http = httpx.AsyncClient(
            base_url="https://api.flutterwave.com/v3",
            http2=True,
            timeout=httpx.Timeout(15.0, connect=5.0),
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=15, keepalive_expiry=60.0),
        )

    async def close(self) -> None:
        await self.http.aclose()

    def _auth_headers(self) -> dict[str, str]:
        secret = self.settings.flw_secret_key
        if not secret:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Flutterwave {self.settings.flw_active_mode} secret key is not configured.",
            )
        return {
            "Authorization": f"Bearer {secret}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    async def create_standard_payment(
        self,
        *,
        tx_ref: str,
        amount_ngn: int,
        redirect_url: str,
        customer_email: str,
        customer_name: str,
        customer_phone: str,
        plan_slug: str,
        plan_name: str,
        duration_label: str,
        user_id: str,
        payment_method: Literal["banktransfer", "card"] = "banktransfer",
    ) -> str:
        payload: dict[str, Any] = {
            "tx_ref": tx_ref,
            "amount": str(amount_ngn),
            "currency": "NGN",
            "redirect_url": redirect_url,
            "payment_options": payment_method,
            "customer": {
                "email": customer_email,
                "phonenumber": customer_phone,
                "name": customer_name,
            },
            "meta": {
                "user_id": user_id,
                "plan_slug": plan_slug,
                "whatsapp_phone": customer_phone,
                "flw_mode": self.settings.flw_active_mode,
            },
            "customizations": {
                "title": "Flow Community",
                "description": f"{plan_name} Membership ({duration_label})",
            },
        }

        # Memberships are fixed-duration and manually renewed. A payment_plan
        # would enable recurring billing and can override the selected method.

        try:
            response = await self.http.post("/payments", headers=self._auth_headers(), json=payload)
        except httpx.TimeoutException as exc:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Flutterwave timed out while initializing checkout. Please try again.",
            ) from exc
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not connect to Flutterwave. Please try again shortly.",
            ) from exc
        try:
            body = response.json()
        except ValueError:
            body = {}
        if not isinstance(body, dict):
            body = {}

        if response.status_code >= 400 or body.get("status") != "success":
            if response.status_code in (401, 403):
                detail = (
                    f"Flutterwave rejected the {self.settings.flw_active_mode} API credentials. "
                    "Please contact Flow support to check the payment configuration."
                )
            else:
                message = body.get("message")
                detail = message if isinstance(message, str) and message else (
                    f"Flutterwave could not initialize checkout (HTTP {response.status_code}). "
                    "Please try again or contact Flow support."
                )
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)

        data = body.get("data")
        link = data.get("link") if isinstance(data, dict) else None
        link = link.strip() if isinstance(link, str) else ""
        if not link:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Flutterwave did not return a checkout link.",
            )
        return link

    async def verify_transaction(self, transaction_id: str | int) -> dict[str, Any]:
        tx_id_str = str(transaction_id).strip()
        if not tx_id_str.isdigit():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid Flutterwave transaction identifier.",
            )

        response = await self.http.get(
            f"/transactions/{tx_id_str}/verify",
            headers=self._auth_headers(),
        )
        try:
            body = response.json()
        except Exception:
            body = {}

        if response.status_code >= 400 or body.get("status") != "success":
            detail = body.get("message") or "Could not verify Flutterwave transaction."
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)

        tx_data = body.get("data")
        if not isinstance(tx_data, dict):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unexpected Flutterwave verification payload.",
            )
        return tx_data
