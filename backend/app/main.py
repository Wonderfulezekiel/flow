import asyncio
from contextlib import asynccontextmanager, suppress
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.core.config import get_settings
from app.core.flutterwave import FlutterwaveClient
from app.core.supabase import SupabaseClient
from app.core.telegram import TelegramClient
from app.routers import admin, health, members, payments, plans, telegram
from app.services.telegram_service import process_telegram_update, run_expiry_sweep

logger = logging.getLogger(__name__)


async def _telegram_polling_loop(app: FastAPI) -> None:
    settings = app.state.settings
    supabase = app.state.supabase
    tg_client = app.state.telegram
    offset: int | None = None

    try:
        wh = await tg_client.get_webhook_info()
        if wh.get("url"):
            await tg_client.delete_webhook(drop_pending_updates=False)
    except Exception:
        pass

    while True:
        try:
            updates = await tg_client.get_updates(offset=offset, timeout=20)
            for upd in updates:
                upd_id = upd.get("update_id")
                if isinstance(upd_id, int):
                    offset = upd_id + 1
                await process_telegram_update(
                    upd,
                    supabase=supabase,
                    telegram=tg_client,
                    settings=settings,
                )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Telegram polling error: %s", exc)
            try:
                await tg_client.reset_client()
            except Exception:
                pass
            await asyncio.sleep(3)


async def _expiry_scheduler_loop(app: FastAPI) -> None:
    settings = app.state.settings
    supabase = app.state.supabase
    tg_client = app.state.telegram
    interval = max(int(settings.telegram_expiry_sweep_interval_seconds or 300), 60)

    await asyncio.sleep(15)
    while True:
        try:
            await run_expiry_sweep(supabase=supabase, telegram=tg_client, settings=settings)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Subscription expiry sweep error: %s", exc)
        await asyncio.sleep(interval)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    supabase = SupabaseClient(settings)
    flutterwave = FlutterwaveClient(settings)
    tg_client = TelegramClient(settings)

    app.state.settings = settings
    app.state.supabase = supabase
    app.state.flutterwave = flutterwave
    app.state.telegram = tg_client

    # Warm active plans cache on boot for sub-millisecond reads
    try:
        if settings.supabase_url and settings.supabase_publishable_key:
            await supabase.get_active_plans()
    except Exception:
        pass

    bg_tasks: list[asyncio.Task[None]] = []
    if settings.telegram_bot_token.strip() and settings.telegram_mode.strip().lower() == "polling":
        bg_tasks.append(asyncio.create_task(_telegram_polling_loop(app)))

    if settings.flow_db_rpc_secret:
        bg_tasks.append(asyncio.create_task(_expiry_scheduler_loop(app)))

    yield

    for task in bg_tasks:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task

    await tg_client.close()
    await flutterwave.close()
    await supabase.close()


settings = get_settings()

app = FastAPI(
    title="Flow Community API",
    version="1.2.0",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Admin-Token"],
)

app.include_router(health.router)
app.include_router(plans.router)
app.include_router(members.router)
app.include_router(payments.router)
app.include_router(telegram.router)
app.include_router(admin.router)
