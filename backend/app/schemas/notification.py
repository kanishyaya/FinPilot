"""
Pydantic schemas for notification preferences and logs.
"""
from datetime import datetime
from pydantic import BaseModel, field_validator
import re


class NotificationPrefsUpdate(BaseModel):
    """Fields the user can update on their notification profile."""
    phone_number: str | None = None
    email_notifications: bool | None = None
    whatsapp_notifications: bool | None = None
    reminder_days: str | None = None   # e.g. "7,1,0"

    @field_validator("phone_number")
    @classmethod
    def validate_phone(cls, v):
        if v is None:
            return v
        # Accept E.164: +<country><number>, 7–15 digits
        if not re.match(r"^\+[1-9]\d{6,14}$", v):
            raise ValueError("Phone must be E.164 format, e.g. +919876543210")
        return v

    @field_validator("reminder_days")
    @classmethod
    def validate_days(cls, v):
        if v is None:
            return v
        parts = [p.strip() for p in v.split(",")]
        for p in parts:
            try:
                d = int(p)
                if d < 0 or d > 365:
                    raise ValueError(f"Day value {d} out of range 0–365")
            except ValueError:
                raise ValueError(f"reminder_days must be comma-separated integers, got '{p}'")
        return v


class NotificationPrefsOut(BaseModel):
    """What we return to the client."""
    email: str
    phone_number: str | None
    email_notifications: bool
    whatsapp_notifications: bool
    reminder_days: str

    model_config = {"from_attributes": True}


class NotificationLogOut(BaseModel):
    id: int
    obligation_id: int
    channel: str
    trigger_key: str
    success: bool
    error_message: str | None
    sent_at: datetime

    model_config = {"from_attributes": True}
