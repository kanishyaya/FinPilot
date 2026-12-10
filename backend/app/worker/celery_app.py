"""
Celery application instance.

Broker  : Redis  (REDIS_URL from .env)
Backend : Redis  (same URL, database 1 for results)
Timezone: UTC
"""
from celery import Celery
from app.core.config import settings

celery = Celery(
    "finpilot",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL.rstrip("/0") + "/1",
    include=["app.worker.tasks"],
)

celery.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
)

# ── Beat schedule ──────────────────────────────────────────────────────────────
celery.conf.beat_schedule = {
    "scan-reminders-hourly": {
        "task": "app.worker.tasks.scan_and_send_reminders",
        "schedule": 3600.0,
    },
    "scan-overdue-daily": {
        "task": "app.worker.tasks.scan_overdue_obligations",
        "schedule": 86400.0,
    },
}
