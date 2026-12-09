from typing import Literal
from pydantic import BaseModel, Field, field_validator


PlanSlug = Literal["monthly", "quarterly", "half_yearly", "annually"]
MembershipStatus = Literal["pending_payment", "payment_submitted", "active", "expired", "cancelled"]


def _normalize_whitespace(value: str) -> str:
    return " ".join(value.strip().split())


def _normalize_phone(value: str) -> str:
    cleaned = _normalize_whitespace(value)
    digits = "".join(ch for ch in cleaned if ch.isdigit())
    if len(digits) < 7 or len(digits) > 16:
        raise ValueError("Enter a valid WhatsApp phone number with country or local digits.")
    return cleaned


class OnboardingRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    whatsapp_phone: str = Field(min_length=7, max_length=32)
    plan_slug: PlanSlug

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, v: str) -> str:
        cleaned = _normalize_whitespace(v)
        if len(cleaned) < 2:
            raise ValueError("Please enter your full name.")
        return cleaned

    @field_validator("whatsapp_phone")
    @classmethod
    def validate_whatsapp_phone(cls, v: str) -> str:
        return _normalize_phone(v)


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    whatsapp_phone: str = Field(min_length=7, max_length=32)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, v: str) -> str:
        cleaned = _normalize_whitespace(v)
        if len(cleaned) < 2:
            raise ValueError("Please enter your full name.")
        return cleaned

    @field_validator("whatsapp_phone")
    @classmethod
    def validate_whatsapp_phone(cls, v: str) -> str:
        return _normalize_phone(v)


class PaymentNoticeRequest(BaseModel):
    plan_slug: PlanSlug | None = None
    payment_reference: str | None = Field(default=None, max_length=120)

    @field_validator("payment_reference")
    @classmethod
    def clean_reference(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = _normalize_whitespace(v)
        return cleaned or None


class PlanChangeRequest(BaseModel):
    plan_slug: PlanSlug


class FlutterwaveInitRequest(BaseModel):
    plan_slug: PlanSlug | None = None
    payment_method: Literal["banktransfer", "card"] = "banktransfer"


class FlutterwaveVerifyRequest(BaseModel):
    transaction_id: str = Field(min_length=1, max_length=64)
    tx_ref: str | None = Field(default=None, max_length=120)


class AdminMembershipUpdateRequest(BaseModel):
    status: MembershipStatus


class AdminBotConfigRequest(BaseModel):
    target_chat_id: str = Field(min_length=2, max_length=64)
    target_chat_title: str = Field(default="", max_length=120)
    target_chat_type: str = Field(default="", max_length=32)
    send_test_message: bool = True


class AdminBotWebhookRequest(BaseModel):
    action: Literal["set", "delete"]
    webhook_url: str = Field(default="", max_length=500)


class AdminBotMessageRequest(BaseModel):
    text: str = Field(min_length=2, max_length=3000)
    telegram_user_id: int | None = None
