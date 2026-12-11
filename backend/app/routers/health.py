from fastapi import APIRouter, Request

router = APIRouter(tags=["health"])


@router.get("/health")
@router.get("/api/v1/health")
async def health_check(request: Request) -> dict[str, str | bool]:
    settings = request.app.state.settings
    return {
        "status": "ok",
        "service": "flow-community-api",
        "environment": settings.environment,
        "flutterwave_mode": settings.flw_active_mode,
        "flutterwave_configured": bool(settings.flw_secret_key),
    }
