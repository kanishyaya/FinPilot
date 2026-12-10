"""
Email sender using Python's built-in smtplib (no external SDK required).

Sends HTML + plain-text multipart emails via SMTP with STARTTLS.
Uses Gmail by default; any SMTP provider works by changing SMTP_HOST/PORT.
"""
import smtplib
import logging
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from app.core.config import settings

log = logging.getLogger(__name__)


def _build_message(to_email: str, to_name: str, subject: str, html_body: str, plain_body: str) -> MIMEMultipart:
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"{settings.EMAIL_FROM_NAME} <{settings.EMAIL_FROM_ADDRESS or settings.SMTP_USER}>"
    msg["To"] = f"{to_name} <{to_email}>"
    msg.attach(MIMEText(plain_body, "plain"))
    msg.attach(MIMEText(html_body, "html"))
    return msg


def send_email(to_email: str, to_name: str, subject: str, html_body: str, plain_body: str) -> None:
    """
    Send a single email.  Raises on failure so the caller can log the error.
    If SMTP_USER is empty, logs a warning and returns (dev/test mode).
    """
    if not settings.SMTP_USER or not settings.SMTP_PASSWORD:
        log.warning("[EMAIL] SMTP not configured — would send to %s: %s", to_email, subject)
        return

    msg = _build_message(to_email, to_name, subject, html_body, plain_body)
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
        server.ehlo()
        server.starttls()
        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.sendmail(settings.SMTP_USER, to_email, msg.as_string())
    log.info("[EMAIL] Sent '%s' to %s", subject, to_email)
