from datetime import datetime, timezone
from sqlalchemy import ForeignKey, DateTime, Boolean, Enum as SAEnum, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
import enum


class ReminderChannelEnum(str, enum.Enum):
    email = "email"
    whatsapp = "whatsapp"
    push = "push"


class Reminder(Base):
    __tablename__ = "reminders"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    obligation_id: Mapped[int] = mapped_column(ForeignKey("obligations.id"), index=True)

    channel: Mapped[ReminderChannelEnum] = mapped_column(SAEnum(ReminderChannelEnum))
    days_before: Mapped[int] = mapped_column(default=1)   # e.g. 7, 1, 0 (overdue)
    is_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    # Relationship
    obligation: Mapped["Obligation"] = relationship(back_populates="reminders")
