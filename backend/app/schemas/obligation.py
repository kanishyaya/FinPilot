from datetime import datetime, date
from decimal import Decimal
from pydantic import BaseModel
from app.models.obligation import FrequencyEnum, StatusEnum


class ObligationCreate(BaseModel):
    name: str
    description: str | None = None
    amount: Decimal
    currency: str = "INR"
    due_date: date
    frequency: FrequencyEnum = FrequencyEnum.monthly
    category_id: int | None = None


class ObligationUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    amount: Decimal | None = None
    due_date: date | None = None
    frequency: FrequencyEnum | None = None
    status: StatusEnum | None = None
    category_id: int | None = None


class ObligationOut(BaseModel):
    id: int
    user_id: int
    category_id: int | None
    name: str
    description: str | None
    amount: Decimal
    currency: str
    due_date: date
    frequency: FrequencyEnum
    status: StatusEnum
    created_at: datetime

    model_config = {"from_attributes": True}
