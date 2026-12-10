"""
Phase 12 — Debt Account Model

Tracks individual debts with their interest rates, outstanding balances,
minimum payments, and type (loan / credit card / EMI / other).
Links optionally to an existing Obligation for payment correlation.
"""
from datetime import datetime, date, timezone
from decimal import Decimal
from sqlalchemy import String, Numeric, Date, DateTime, ForeignKey, Enum as SAEnum, Integer, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
import enum


class DebtTypeEnum(str, enum.Enum):
    home_loan       = "home_loan"
    car_loan        = "car_loan"
    personal_loan   = "personal_loan"
    credit_card     = "credit_card"
    education_loan  = "education_loan"
    business_loan   = "business_loan"
    emi             = "emi"
    other           = "other"


class DebtAccount(Base):
    __tablename__ = "debt_accounts"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    # Optional link to an existing obligation (e.g. a monthly EMI obligation)
    obligation_id: Mapped[int | None] = mapped_column(
        ForeignKey("obligations.id"), nullable=True, index=True
    )

    name: Mapped[str] = mapped_column(String(150))
    debt_type: Mapped[DebtTypeEnum] = mapped_column(SAEnum(DebtTypeEnum), default=DebtTypeEnum.personal_loan)

    # Balance & rate
    outstanding_balance: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    original_principal: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    annual_interest_rate: Mapped[Decimal] = mapped_column(Numeric(6, 3))   # e.g. 18.500
    minimum_monthly_payment: Mapped[Decimal] = mapped_column(Numeric(12, 2))

    # Tenure / dates
    tenure_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    currency: Mapped[str] = mapped_column(String(10), default="INR")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    user: Mapped["User"] = relationship(back_populates="debt_accounts")
