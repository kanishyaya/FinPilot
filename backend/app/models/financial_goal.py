"""
Phase 13 — Financial Goal Model

Tracks user-defined savings goals (car, house, emergency fund, investment, etc.)
with target amounts, deadlines, current savings, and monthly contributions.
Links optionally to an obligation for automated contribution tracking.
"""
from datetime import datetime, date, timezone
from decimal import Decimal
from sqlalchemy import String, Numeric, Date, DateTime, ForeignKey, Enum as SAEnum, Boolean, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
import enum


class GoalCategoryEnum(str, enum.Enum):
    car         = "car"
    house       = "house"
    emergency   = "emergency"
    investment  = "investment"
    education   = "education"
    travel      = "travel"
    wedding     = "wedding"
    retirement  = "retirement"
    business    = "business"
    other       = "other"


class GoalStatusEnum(str, enum.Enum):
    active      = "active"
    completed   = "completed"
    paused      = "paused"


class FinancialGoal(Base):
    __tablename__ = "financial_goals"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    name: Mapped[str] = mapped_column(String(150))
    category: Mapped[GoalCategoryEnum] = mapped_column(SAEnum(GoalCategoryEnum), default=GoalCategoryEnum.other)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Goal financials
    target_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    current_savings: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0"))
    monthly_contribution: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))

    # Timeline
    target_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    start_date: Mapped[date] = mapped_column(Date, default=lambda: date.today())

    # Status
    status: Mapped[GoalStatusEnum] = mapped_column(SAEnum(GoalStatusEnum), default=GoalStatusEnum.active)
    currency: Mapped[str] = mapped_column(String(10), default="INR")
    priority: Mapped[int] = mapped_column(default=1)  # 1=High, 2=Medium, 3=Low

    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    user: Mapped["User"] = relationship(back_populates="financial_goals")
