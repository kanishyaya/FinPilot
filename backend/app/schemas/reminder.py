from datetime import datetime
from pydantic import BaseModel
from app.models.reminder import ReminderChannelEnum


class ReminderCreate(BaseModel):
    channel: ReminderChannelEnum
    days_before: int = 1


class ReminderOut(BaseModel):
    id: int
    obligation_id: int
    channel: ReminderChannelEnum
    days_before: int
    is_sent: bool
    sent_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}
