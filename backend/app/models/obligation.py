from datetime import datetime, date, timezone
from decimal import Decimal
from sqlalchemy import String, Numeric, Date, DateTime, ForeignKey, Enum as SAEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
import enum


class FrequencyEnum(str, enum.Enum):
    one_time = "one_time"
    weekly = "weekly"
    monthly = "monthly"
    quarterly = "quarterly"
    yearly = "yearly"


class StatusEnum(str, enum.Enum):
    upcoming = "upcoming"
    paid = "paid"
    overdue = "overdue"


class Obligation(Base):
    __tablename__ = "obligations"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)

    name: Mapped[str] = mapped_column(String(150))
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(10), default="INR")

    due_date: Mapped[date] = mapped_column(Date, index=True)
    frequency: Mapped[FrequencyEnum] = mapped_column(SAEnum(FrequencyEnum), default=FrequencyEnum.monthly)
    status: Mapped[StatusEnum] = mapped_column(SAEnum(StatusEnum), default=StatusEnum.upcoming)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    user: Mapped["User"] = relationship(back_populates="obligations")
    category: Mapped["Category | None"] = relationship(back_populates="obligations")
    reminders: Mapped[list["Reminder"]] = relationship(back_populates="obligation", cascade="all, delete-orphan")
    payment_history: Mapped[list["PaymentHistory"]] = relationship(back_populates="obligation", cascade="all, delete-orphan")
