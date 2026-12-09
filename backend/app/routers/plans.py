from fastapi import APIRouter, Request, Response

router = APIRouter(prefix="/api/v1", tags=["plans"])


@router.get("/plans")
async def list_plans(request: Request, response: Response) -> dict[str, object]:
    supabase = request.app.state.supabase
    plans = await supabase.get_active_plans()
    response.headers["Cache-Control"] = "public, max-age=60, stale-while-revalidate=300"
    return {"plans": plans}
