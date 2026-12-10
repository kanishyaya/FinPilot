"""
NotificationLog — deduplication table for sent notifications.

One row = one successfully dispatched notification.
Before sending, we check this table: if a matching row already exists
we skip delivery (preventing duplicate SMS / email spam).

Unique key: (obligation_id, channel, trigger_type)
  trigger_type examples: "7d_before", "1d_before", "on_due", "overdue_1", "overdue_7"
"""
from datetime import datetime, timezone
from sqlalchemy import String, Boolean, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base


class NotificationLog(Base):
    __tablename__ = "notification_logs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)

    # Who & what
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    obligation_id: Mapped[int] = mapped_column(ForeignKey("obligations.id", ondelete="CASCADE"), index=True)

    # Channel: "email" | "whatsapp"
    channel: Mapped[str] = mapped_column(String(20))

    # Identifies which scheduled trigger fired, e.g. "7d_before", "1d_before", "on_due", "overdue_3"
    trigger_key: Mapped[str] = mapped_column(String(50))

    # Outcome
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)

    sent_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    # Relationships
    user: Mapped["User"] = relationship(back_populates="notification_logs")

    # Deduplication constraint
    __table_args__ = (
        UniqueConstraint("obligation_id", "channel", "trigger_key", name="uq_notif_dedup"),
    )
