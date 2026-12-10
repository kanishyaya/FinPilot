"""
Notification preferences and log API routes.

All endpoints require JWT authentication.

GET  /api/notifications/preferences          — get current user's prefs
PUT  /api/notifications/preferences          — update prefs
GET  /api/notifications/logs                 — recent notification history
POST /api/notifications/test                 — fire a test notification immediately
POST /api/notifications/scan                 — manually trigger the reminder scan (dev/admin)
"""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.models.notification_log import NotificationLog
from app.models.obligation import Obligation
from app.schemas.notification import (
    NotificationPrefsUpdate,
    NotificationPrefsOut,
    NotificationLogOut,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])


# ── Preferences ───────────────────────────────────────────────────────────────

@router.get("/preferences", response_model=NotificationPrefsOut)
def get_preferences(
    current_user: User = Depends(get_current_user),
):
    """Return the authenticated user's notification preferences."""
    return NotificationPrefsOut(
        email=current_user.email,
        phone_number=current_user.phone_number,
        email_notifications=current_user.email_notifications,
        whatsapp_notifications=current_user.whatsapp_notifications,
        reminder_days=current_user.reminder_days or "7,1,0",
    )


@router.put("/preferences", response_model=NotificationPrefsOut)
def update_preferences(
    data: NotificationPrefsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update the authenticated user's notification preferences."""
    for field, value in data.model_dump(exclude_none=True).items():
        setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return NotificationPrefsOut(
        email=current_user.email,
        phone_number=current_user.phone_number,
        email_notifications=current_user.email_notifications,
        whatsapp_notifications=current_user.whatsapp_notifications,
        reminder_days=current_user.reminder_days or "7,1,0",
    )


# ── Notification logs ─────────────────────────────────────────────────────────

@router.get("/logs", response_model=list[NotificationLogOut])
def get_logs(
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the most recent notification logs for the authenticated user."""
    logs = (
        db.query(NotificationLog)
        .filter(NotificationLog.user_id == current_user.id)
        .order_by(NotificationLog.sent_at.desc())
        .limit(limit)
        .all()
    )
    return logs


# ── Test notification ─────────────────────────────────────────────────────────

@router.post("/test", status_code=status.HTTP_202_ACCEPTED)
def send_test_notification(
    obligation_id: int = Query(..., description="Obligation to use as test payload"),
    channel: str = Query("email", description="'email' or 'whatsapp'"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Queue a test notification for the given obligation immediately.
    Useful for verifying SMTP/Twilio credentials without waiting for the scheduler.
    """
    if channel not in ("email", "whatsapp"):
        raise HTTPException(status_code=400, detail="channel must be 'email' or 'whatsapp'")

    ob = db.query(Obligation).filter(
        Obligation.id == obligation_id,
        Obligation.user_id == current_user.id,
    ).first()
    if not ob:
        raise HTTPException(status_code=404, detail="Obligation not found")

    if channel == "whatsapp" and not current_user.phone_number:
        raise HTTPException(status_code=400, detail="Set a phone number in your notification preferences first")

    # Enqueue via Celery (non-blocking)
    from app.worker.tasks import trigger_test_notification
    task = trigger_test_notification.delay(current_user.id, obligation_id, channel)

    return {"queued": True, "task_id": task.id, "channel": channel}


# ── Manual scan trigger (dev / admin use) ─────────────────────────────────────

@router.post("/scan", status_code=status.HTTP_202_ACCEPTED)
def trigger_scan(
    current_user: User = Depends(get_current_user),
):
    """
    Manually trigger the reminder scan task.
    Handy during development to test scheduling without waiting an hour.
    """
    from app.worker.tasks import scan_and_send_reminders, scan_overdue_obligations
    t1 = scan_and_send_reminders.delay()
    t2 = scan_overdue_obligations.delay()
    return {
        "queued": True,
        "upcoming_task_id": t1.id,
        "overdue_task_id": t2.id,
    }
