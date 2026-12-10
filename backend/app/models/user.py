from datetime import datetime, timezone
from sqlalchemy import String, Boolean, DateTime, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    # ── Phase 5: Notification preferences ────────────────────────────────────
    # Contact channels
    phone_number: Mapped[str | None] = mapped_column(String(20), nullable=True)   # E.164 e.g. +919876543210

    # Channel toggles
    email_notifications: Mapped[bool] = mapped_column(Boolean, default=True)
    whatsapp_notifications: Mapped[bool] = mapped_column(Boolean, default=False)

    # Comma-separated days-before list, e.g. "7,1,0"
    # 0 means "on the due date itself"; negative values = overdue alerts (stored as positive, handled by sign)
    reminder_days: Mapped[str] = mapped_column(String(50), default="7,1,0")

    # Relationships
    categories: Mapped[list["Category"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    obligations: Mapped[list["Obligation"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    notification_logs: Mapped[list["NotificationLog"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    # Phase 12: Debt accounts
    debt_accounts: Mapped[list["DebtAccount"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    # Phase 13: Financial Goals
    financial_goals: Mapped[list["FinancialGoal"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    # Phase 14: Net Worth
    net_worth_assets: Mapped[list["NetWorthAsset"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    net_worth_snapshots: Mapped[list["NetWorthSnapshot"]] = relationship(back_populates="user", cascade="all, delete-orphan")

    # Phase 15: Budget Planner
    budget_profile: Mapped["BudgetProfile | None"] = relationship(
        "BudgetProfile", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
