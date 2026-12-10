"""
RazorpayOrder — ephemeral record that ties a Razorpay order_id to a user
and an obligation before payment verification completes.

Lifecycle:
  1. POST /api/payments/create-order  → row inserted (status=pending)
  2. User completes checkout          → frontend calls /verify
  3. /verify succeeds                 → status=paid  (PaymentHistory updated)
  4. /verify fails / webhook fails    → status=failed
"""
from datetime import datetime, timezone
from decimal import Decimal
from sqlalchemy import ForeignKey, DateTime, Numeric, String, Integer, Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
import enum


class OrderStatusEnum(str, enum.Enum):
    pending  = "pending"
    paid     = "paid"
    failed   = "failed"
    expired  = "expired"


class RazorpayOrder(Base):
    __tablename__ = "razorpay_orders"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    razorpay_order_id: Mapped[str] = mapped_column(String(100), unique=True, index=True)

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    obligation_id: Mapped[int] = mapped_column(ForeignKey("obligations.id"), index=True)

    amount_paise: Mapped[int] = mapped_column(Integer)   # amount × 100 (paise)
    amount_inr: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(10), default="INR")

    status: Mapped[OrderStatusEnum] = mapped_column(
        SAEnum(OrderStatusEnum), default=OrderStatusEnum.pending
    )

    payment_history_id: Mapped[int | None] = mapped_column(
        ForeignKey("payment_history.id"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    user: Mapped["User"] = relationship()
    obligation: Mapped["Obligation"] = relationship()
