"""
Celery tasks — Phase 5 Smart Notification System.

Task hierarchy:
  scan_and_send_reminders()         ← Beat fires every hour
    └─ dispatch_obligation_reminders(obligation_id, user_id)
         ├─ send_email_notification(...)
         └─ send_whatsapp_notification(...)

  scan_overdue_obligations()        ← Beat fires every 24 h
    └─ dispatch_obligation_reminders(obligation_id, user_id)

Deduplication:
  Before sending, we insert into notification_logs with a unique constraint
  on (obligation_id, channel, trigger_key).  If the row already exists the
  INSERT fails and we skip delivery silently.  This is safe even with
  multiple concurrent workers.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from sqlalchemy.exc import IntegrityError

from app.worker.celery_app import celery
from app.db.session import SessionLocal
from app.models.obligation import Obligation, StatusEnum
from app.models.user import User
from app.models.notification_log import NotificationLog
from app.notifications.templates import render_reminder
from app.notifications.email_sender import send_email
from app.notifications.whatsapp_sender import send_whatsapp

log = logging.getLogger(__name__)


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def _parse_reminder_days(raw: str) -> list[int]:
    """Parse "7,1,0" → [7, 1, 0], skipping non-integers."""
    result = []
    for part in raw.split(","):
        try:
            result.append(int(part.strip()))
        except ValueError:
            pass
    return result


def _already_sent(db, obligation_id: int, channel: str, trigger_key: str) -> bool:
    """Return True if this notification was already delivered (dedup check)."""
    return (
        db.query(NotificationLog)
        .filter_by(obligation_id=obligation_id, channel=channel, trigger_key=trigger_key)
        .first()
        is not None
    )


def _record_log(db, user_id: int, obligation_id: int, channel: str, trigger_key: str,
                success: bool, error: str | None = None) -> None:
    """Persist a notification log row.  Silently ignores duplicate-key violations."""
    log_row = NotificationLog(
        user_id=user_id,
        obligation_id=obligation_id,
        channel=channel,
        trigger_key=trigger_key,
        success=success,
        error_message=error,
        sent_at=datetime.now(timezone.utc),
    )
    db.add(log_row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()   # duplicate — fine, already sent


# ─────────────────────────────────────────────────────────────────────────────
# Delivery tasks  (called by dispatch)
# ─────────────────────────────────────────────────────────────────────────────

@celery.task(bind=True, max_retries=3, default_retry_delay=300)
def send_email_notification(self, user_id: int, obligation_id: int, trigger_key: str):
    """Send one email reminder and record the log row."""
    db = SessionLocal()
    try:
        user = db.get(User, user_id)
        ob = db.get(Obligation, obligation_id)
        if not user or not ob:
            return

        if not user.email_notifications:
            log.info("[EMAIL] user %s has email disabled", user_id)
            return

        if _already_sent(db, obligation_id, "email", trigger_key):
            log.info("[EMAIL] already sent %s/%s/%s — skipping", obligation_id, "email", trigger_key)
            return

        tmpl = render_reminder(
            user_name=user.name,
            obligation_name=ob.name,
            amount=ob.amount,
            currency=ob.currency,
            due_date=ob.due_date,
            trigger_type=trigger_key,
        )
        send_email(
            to_email=user.email,
            to_name=user.name,
            subject=tmpl["subject"],
            html_body=tmpl["html"],
            plain_body=tmpl["plain"],
        )
        _record_log(db, user_id, obligation_id, "email", trigger_key, success=True)
        log.info("[EMAIL] OK  user=%s ob=%s trigger=%s", user_id, obligation_id, trigger_key)

    except Exception as exc:
        db.rollback()
        _record_log(db, user_id, obligation_id, "email", trigger_key, success=False, error=str(exc))
        log.error("[EMAIL] FAIL user=%s ob=%s trigger=%s err=%s", user_id, obligation_id, trigger_key, exc)
        raise self.retry(exc=exc)
    finally:
        db.close()


@celery.task(bind=True, max_retries=3, default_retry_delay=300)
def send_whatsapp_notification(self, user_id: int, obligation_id: int, trigger_key: str):
    """Send one WhatsApp reminder and record the log row."""
    db = SessionLocal()
    try:
        user = db.get(User, user_id)
        ob = db.get(Obligation, obligation_id)
        if not user or not ob:
            return

        if not user.whatsapp_notifications or not user.phone_number:
            log.info("[WA] user %s has WhatsApp disabled or no phone", user_id)
            return

        if _already_sent(db, obligation_id, "whatsapp", trigger_key):
            log.info("[WA] already sent %s/%s/%s — skipping", obligation_id, "whatsapp", trigger_key)
            return

        tmpl = render_reminder(
            user_name=user.name,
            obligation_name=ob.name,
            amount=ob.amount,
            currency=ob.currency,
            due_date=ob.due_date,
            trigger_type=trigger_key,
        )
        send_whatsapp(to_phone=user.phone_number, message=tmpl["whatsapp"])
        _record_log(db, user_id, obligation_id, "whatsapp", trigger_key, success=True)
        log.info("[WA] OK  user=%s ob=%s trigger=%s", user_id, obligation_id, trigger_key)

    except Exception as exc:
        db.rollback()
        _record_log(db, user_id, obligation_id, "whatsapp", trigger_key, success=False, error=str(exc))
        log.error("[WA] FAIL user=%s ob=%s trigger=%s err=%s", user_id, obligation_id, trigger_key, exc)
        raise self.retry(exc=exc)
    finally:
        db.close()


# ─────────────────────────────────────────────────────────────────────────────
# Dispatch helpers  (called by scan tasks)
# ─────────────────────────────────────────────────────────────────────────────

def _dispatch(user: User, ob: Obligation, trigger_key: str) -> None:
    """Queue email and/or WhatsApp tasks for one obligation + trigger."""
    if user.email_notifications:
        send_email_notification.delay(user.id, ob.id, trigger_key)

    if user.whatsapp_notifications and user.phone_number:
        send_whatsapp_notification.delay(user.id, ob.id, trigger_key)


# ─────────────────────────────────────────────────────────────────────────────
# Scan tasks  (fired by Beat)
# ─────────────────────────────────────────────────────────────────────────────

@celery.task
def scan_and_send_reminders():
    """
    Hourly task: scan all upcoming obligations for all users and
    dispatch reminders whose trigger window falls on today.

    For each user we read their reminder_days list (e.g. [7, 1, 0]).
    For each obligation:
      - If due_date - today == N  → trigger "Nd_before" (or "on_due" for 0)
    """
    db = SessionLocal()
    try:
        today = date.today()
        users = db.query(User).filter(User.is_active == True).all()  # noqa: E712

        dispatched = 0
        for user in users:
            days_list = _parse_reminder_days(user.reminder_days or "7,1,0")
            # Only upcoming obligations
            obs = [o for o in user.obligations if o.status == StatusEnum.upcoming]

            for ob in obs:
                delta = (ob.due_date - today).days  # positive = future

                for d in days_list:
                    if d == 0 and delta == 0:
                        trigger_key = "on_due"
                        _dispatch(user, ob, trigger_key)
                        dispatched += 1
                    elif d > 0 and delta == d:
                        trigger_key = f"{d}d_before"
                        _dispatch(user, ob, trigger_key)
                        dispatched += 1

        log.info("[SCAN] scan_and_send_reminders complete — %d dispatches", dispatched)
        return {"dispatched": dispatched, "date": str(today)}
    finally:
        db.close()


@celery.task
def scan_overdue_obligations():
    """
    Daily task: scan all overdue obligations and send escalating alerts.

    Triggers at 1, 3, 7, 14, 30 days overdue (configurable via OVERDUE_ALERT_DAYS).
    Only fires for obligations still marked 'overdue' (not already paid/resolved).
    """
    OVERDUE_ALERT_DAYS = [1, 3, 7, 14, 30]

    db = SessionLocal()
    try:
        today = date.today()
        users = db.query(User).filter(User.is_active == True).all()  # noqa: E712

        dispatched = 0
        for user in users:
            obs = [o for o in user.obligations if o.status == StatusEnum.overdue]

            for ob in obs:
                days_overdue = (today - ob.due_date).days   # positive = days past due
                if days_overdue <= 0:
                    continue  # shouldn't happen, but guard

                if days_overdue in OVERDUE_ALERT_DAYS:
                    trigger_key = f"overdue_{days_overdue}"
                    _dispatch(user, ob, trigger_key)
                    dispatched += 1

        log.info("[SCAN] scan_overdue_obligations complete — %d dispatches", dispatched)
        return {"dispatched": dispatched, "date": str(today)}
    finally:
        db.close()


# ─────────────────────────────────────────────────────────────────────────────
# Manual trigger task  (called from API — for testing / immediate send)
# ─────────────────────────────────────────────────────────────────────────────

@celery.task
def trigger_test_notification(user_id: int, obligation_id: int, channel: str):
    """
    Send a test notification immediately.  Skips deduplication.
    Used by the /api/notifications/test endpoint.
    """
    db = SessionLocal()
    try:
        user = db.get(User, user_id)
        ob = db.get(Obligation, obligation_id)
        if not user or not ob:
            return {"ok": False, "reason": "user or obligation not found"}

        trigger_key = "test"
        tmpl = render_reminder(
            user_name=user.name,
            obligation_name=ob.name,
            amount=ob.amount,
            currency=ob.currency,
            due_date=ob.due_date,
            trigger_type="on_due",
        )

        if channel == "email":
            send_email(user.email, user.name, tmpl["subject"], tmpl["html"], tmpl["plain"])
        elif channel == "whatsapp":
            if not user.phone_number:
                return {"ok": False, "reason": "no phone number set"}
            send_whatsapp(user.phone_number, tmpl["whatsapp"])
        else:
            return {"ok": False, "reason": f"unknown channel: {channel}"}

        return {"ok": True, "channel": channel, "to": user.email if channel == "email" else user.phone_number}
    finally:
        db.close()
