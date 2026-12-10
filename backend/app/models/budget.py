"""
Phase 15 — Budget Planner ORM Models
"""
from datetime import datetime, date, timezone
from decimal import Decimal
from sqlalchemy import String, Numeric, Date, DateTime, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base


class BudgetProfile(Base):
    """One row per user — stores income, savings goal pct, and category limits (JSON)."""
    __tablename__ = "budget_profiles"

    id:               Mapped[int]        = mapped_column(primary_key=True, index=True)
    user_id:          Mapped[int]        = mapped_column(ForeignKey("users.id"), unique=True, index=True)
    monthly_income:   Mapped[Decimal]    = mapped_column(Numeric(14, 2), default=0)
    savings_goal_pct: Mapped[Decimal]    = mapped_column(Numeric(5, 2), default=20)
    category_limits:  Mapped[str | None] = mapped_column(Text, nullable=True)
    currency:         Mapped[str]        = mapped_column(String(10), default="INR")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    user:   Mapped["User"]              = relationship("User", back_populates="budget_profile")
    spends: Mapped[list["BudgetSpend"]] = relationship(
        back_populates="profile", cascade="all, delete-orphan"
    )


class BudgetSpend(Base):
    """One spend entry logged by the user."""
    __tablename__ = "budget_spends"

    id:          Mapped[int]        = mapped_column(primary_key=True, index=True)
    profile_id:  Mapped[int]        = mapped_column(ForeignKey("budget_profiles.id"), index=True)
    user_id:     Mapped[int]        = mapped_column(ForeignKey("users.id"), index=True)
    category:    Mapped[str]        = mapped_column(String(100))
    description: Mapped[str | None] = mapped_column(String(300), nullable=True)
    amount:      Mapped[Decimal]    = mapped_column(Numeric(12, 2))
    spend_date:  Mapped[date]       = mapped_column(Date, index=True)
    created_at:  Mapped[datetime]   = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    profile: Mapped["BudgetProfile"] = relationship(back_populates="spends")
