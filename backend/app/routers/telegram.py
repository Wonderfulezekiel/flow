import secrets
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status

from app.core.security import AuthUser, verify_supabase_token
from app.services.telegram_service import get_activation_payload_for_user, process_telegram_update

router = APIRouter(prefix="/api/v1/telegram", tags=["telegram"])


@router.get("/activation")
async def get_telegram_activation(
    request: Request,
    response: Response,
    user: AuthUser = Depends(verify_supabase_token),
) -> dict[str, Any]:
    """Mint or reuse a single-use 15-minute Telegram activation link and auto-issue invite if linked."""
    response.headers["Cache-Control"] = "private, no-store"
    settings = request.app.state.settings
    supabase = request.app.state.supabase
    telegram = request.app.state.telegram

    if not settings.flow_db_rpc_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="FLOW_DB_RPC_SECRET is missing in backend/.env.",
        )

    return await get_activation_payload_for_user(
        user.user_id,
        supabase=supabase,
        telegram=telegram,
        settings=settings,
    )


@router.post("/webhook")
async def telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: str | None = Header(default=None),
) -> dict[str, bool]:
    settings = request.app.state.settings
    supabase = request.app.state.supabase
    telegram = request.app.state.telegram

    expected_secret = settings.telegram_webhook_secret.strip()
    if settings.environment.strip().lower() == "production" and not expected_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="TELEGRAM_WEBHOOK_SECRET must be configured in production.",
        )
    if expected_secret:
        if not x_telegram_bot_api_secret_token or not secrets.compare_digest(
            x_telegram_bot_api_secret_token.strip(), expected_secret
        ):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Telegram webhook secret.")

    try:
        update = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed update payload.") from exc

    if isinstance(update, dict):
        await process_telegram_update(update, supabase=supabase, telegram=telegram, settings=settings)
    return {"ok": True}
