from datetime import datetime, date, timezone
from decimal import Decimal
from sqlalchemy import ForeignKey, Date, DateTime, Numeric, String, Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
import enum


class PaymentStatusEnum(str, enum.Enum):
    initiated  = "initiated"   # order created, user sent to checkout
    success    = "success"     # verified by backend
    failed     = "failed"      # payment failed / cancelled
    refunded   = "refunded"    # (future use)


class PaymentHistory(Base):
    __tablename__ = "payment_history"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    obligation_id: Mapped[int] = mapped_column(ForeignKey("obligations.id"), index=True)

    amount_paid: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    paid_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    payment_method: Mapped[str | None] = mapped_column(String(50), nullable=True)
    transaction_ref: Mapped[str | None] = mapped_column(String(200), nullable=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)

    # ── Razorpay fields (Phase 8) ─────────────────────────────────────────────
    razorpay_order_id: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    razorpay_signature: Mapped[str | None] = mapped_column(String(256), nullable=True)
    payment_status: Mapped[PaymentStatusEnum] = mapped_column(
        SAEnum(PaymentStatusEnum), default=PaymentStatusEnum.initiated
    )

    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Relationship
    obligation: Mapped["Obligation"] = relationship(back_populates="payment_history")
