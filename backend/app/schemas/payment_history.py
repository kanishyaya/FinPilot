from datetime import datetime, date
from decimal import Decimal
from pydantic import BaseModel
from app.models.payment_history import PaymentStatusEnum


# ── Legacy manual payment (still usable) ─────────────────────────────────────

class PaymentHistoryCreate(BaseModel):
    amount_paid: Decimal
    paid_on: date
    payment_method: str | None = None
    transaction_ref: str | None = None
    note: str | None = None


class PaymentHistoryOut(BaseModel):
    id: int
    obligation_id: int
    amount_paid: Decimal
    paid_on: date | None
    payment_method: str | None
    transaction_ref: str | None
    note: str | None
    recorded_at: datetime
    # Phase 8
    razorpay_order_id: str | None = None
    razorpay_payment_id: str | None = None
    payment_status: PaymentStatusEnum = PaymentStatusEnum.success
    verified_at: datetime | None = None

    model_config = {"from_attributes": True}


# ── Phase 8: Razorpay order creation ─────────────────────────────────────────

class CreateOrderRequest(BaseModel):
    obligation_id: int
    note: str | None = None


class CreateOrderResponse(BaseModel):
    razorpay_order_id: str
    amount_paise: int
    amount_inr: float
    currency: str
    key_id: str          # public key — safe to send to frontend
    obligation_name: str
    payment_history_id: int


# ── Phase 8: Client-side verification ────────────────────────────────────────

class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class VerifyPaymentResponse(BaseModel):
    success: bool
    message: str
    payment_history_id: int | None = None
    obligation_id: int | None = None
