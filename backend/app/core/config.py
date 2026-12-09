from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from backend/.env and environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_secret_key: str = ""
    flow_db_rpc_secret: str = ""

    environment: str = "development"
    allowed_origins: str = "http://127.0.0.1:3000,http://localhost:3000"
    frontend_base_url: str = "http://127.0.0.1:3000"
    admin_access_token: str = ""

    flow_notify_email: str = "workflowafrica100@gmail.com"
    gmail_user: str = ""
    gmail_app_password: str = ""

    # Flutterwave Test / Live seamless switcher
    flw_mode: str = "test"
    flw_payment_options: str = "banktransfer,card,ussd"

    flw_test_public_key: str = ""
    flw_test_secret_key: str = ""
    flw_test_encryption_key: str = ""
    flw_test_webhook_hash: str = ""
    flw_test_plan_id_monthly: str = ""
    flw_test_plan_id_quarterly: str = ""
    flw_test_plan_id_half_yearly: str = ""
    flw_test_plan_id_annually: str = ""

    flw_live_public_key: str = ""
    flw_live_secret_key: str = ""
    flw_live_encryption_key: str = ""
    flw_live_webhook_hash: str = ""
    flw_live_plan_id_monthly: str = ""
    flw_live_plan_id_quarterly: str = ""
    flw_live_plan_id_half_yearly: str = ""
    flw_live_plan_id_annually: str = ""

    # Telegram Bot Integration
    telegram_bot_token: str = ""
    telegram_bot_username: str = "flowcommunitybot"
    telegram_chat_id: str = ""
    telegram_mode: str = "polling"
    telegram_webhook_url: str = ""
    telegram_webhook_secret: str = ""
    telegram_token_ttl_seconds: int = 900
    telegram_expiry_warning_hours: int = 48
    telegram_expiry_sweep_interval_seconds: int = 300

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip().rstrip("/") for origin in self.allowed_origins.split(",") if origin.strip()]

    @property
    def supabase_rest_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/rest/v1"

    @property
    def supabase_jwks_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"

    @property
    def flw_is_live(self) -> bool:
        return self.flw_mode.strip().lower() == "live"

    @property
    def flw_active_mode(self) -> str:
        return "live" if self.flw_is_live else "test"

    @property
    def flw_public_key(self) -> str:
        return (self.flw_live_public_key if self.flw_is_live else self.flw_test_public_key).strip()

    @property
    def flw_secret_key(self) -> str:
        return (self.flw_live_secret_key if self.flw_is_live else self.flw_test_secret_key).strip()

    @property
    def flw_encryption_key(self) -> str:
        return (self.flw_live_encryption_key if self.flw_is_live else self.flw_test_encryption_key).strip()

    @property
    def flw_webhook_hash(self) -> str:
        return (self.flw_live_webhook_hash if self.flw_is_live else self.flw_test_webhook_hash).strip()

    def flw_plan_id(self, slug: str) -> str:
        mapping = (
            {
                "monthly": self.flw_live_plan_id_monthly,
                "quarterly": self.flw_live_plan_id_quarterly,
                "half_yearly": self.flw_live_plan_id_half_yearly,
                "annually": self.flw_live_plan_id_annually,
            }
            if self.flw_is_live
            else {
                "monthly": self.flw_test_plan_id_monthly,
                "quarterly": self.flw_test_plan_id_quarterly,
                "half_yearly": self.flw_test_plan_id_half_yearly,
                "annually": self.flw_test_plan_id_annually,
            }
        )
        return mapping.get(slug, "").strip()


@lru_cache
def get_settings() -> Settings:
    return Settings()
