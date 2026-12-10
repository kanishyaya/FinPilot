"""
WhatsApp sender via Twilio's WhatsApp API.

Twilio Sandbox (free, for testing):
  - Join: https://www.twilio.com/console/sms/whatsapp/sandbox
  - From number: whatsapp:+14155238886

Production: you must get a Twilio-approved WhatsApp Business number and
set TWILIO_WHATSAPP_FROM to whatsapp:+<your_approved_number>.

No external SDK is required — we use Twilio's REST API directly via the
`twilio` package (already in requirements.txt after this phase).
"""
import logging
from app.core.config import settings

log = logging.getLogger(__name__)


def send_whatsapp(to_phone: str, message: str) -> None:
    """
    Send a WhatsApp message to `to_phone` (E.164 format, e.g. +919876543210).
    Raises on failure.  Skips gracefully if Twilio credentials are absent.
    """
    if not settings.TWILIO_ACCOUNT_SID or not settings.TWILIO_AUTH_TOKEN:
        log.warning("[WHATSAPP] Twilio not configured — would send to %s: %s", to_phone, message[:60])
        return

    try:
        from twilio.rest import Client  # imported lazily — only needed at runtime
    except ImportError:
        log.error("[WHATSAPP] twilio package not installed. Run: pip install twilio")
        return

    client = Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
    msg = client.messages.create(
        from_=settings.TWILIO_WHATSAPP_FROM,
        to=f"whatsapp:{to_phone}",
        body=message,
    )
    log.info("[WHATSAPP] Sent SID=%s to %s", msg.sid, to_phone)
