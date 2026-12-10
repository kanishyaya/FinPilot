"""
Razorpay service — all Razorpay SDK calls are isolated here.

Responsibilities:
  - Create a Razorpay order via the REST API
  - Verify the HMAC-SHA256 payment signature
  - Verify webhook signatures
  - Provide the Razorpay client (lazy-initialised once)

Nothing in this module touches the database; that belongs to the CRUD layer.
Secret keys never leave the backend.
"""
import hashlib
import hmac
import logging
import razorpay

from app.core.config import settings

logger = logging.getLogger(__name__)

# ── Lazy singleton ────────────────────────────────────────────────────────────

_client: razorpay.Client | None = None


def get_razorpay_client() -> razorpay.Client:
    """Return a shared Razorpay client, initialised once."""
    global _client
    if _client is None:
        _client = razorpay.Client(
            auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET)
        )
        _client.set_app_details({"title": "FinPilot", "version": "8.0"})
    return _client


# ── Order creation ────────────────────────────────────────────────────────────

def create_order(amount_inr: float, currency: str = "INR", receipt: str = "") -> dict:
    """
    Create a Razorpay order.

    Args:
        amount_inr: Amount in rupees (will be converted to paise).
        currency: 3-letter ISO currency code.  Only INR supported in Test Mode.
        receipt: Arbitrary string (≤40 chars) for your reference.

    Returns:
        Razorpay order dict with at least: id, amount, currency, status.

    Raises:
        razorpay.errors.BadRequestError / Exception on API failure.
    """
    client = get_razorpay_client()
    amount_paise = int(round(amount_inr * 100))   # Razorpay always works in paise
    order_data = {
        "amount": amount_paise,
        "currency": currency,
        "receipt": receipt[:40] if receipt else "",
        "payment_capture": 1,   # auto-capture
    }
    order = client.order.create(data=order_data)
    logger.info("Razorpay order created: %s  amount=%s paise", order["id"], amount_paise)
    return order


# ── Payment signature verification ───────────────────────────────────────────

def verify_payment_signature(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
) -> bool:
    """
    Verify the HMAC-SHA256 signature returned by Razorpay Checkout.

    The spec (https://razorpay.com/docs/payments/payment-gateway/web-integration/
    standard/build-integration/#step-3-handle-the-success-response) says:

        generated_signature = HMAC_SHA256(
            key   = KEY_SECRET,
            data  = razorpay_order_id + "|" + razorpay_payment_id
        )

    Returns True only when the generated signature matches the provided one.
    """
    try:
        msg = f"{razorpay_order_id}|{razorpay_payment_id}".encode()
        secret = settings.RAZORPAY_KEY_SECRET.encode()
        generated = hmac.new(secret, msg, hashlib.sha256).hexdigest()
        return hmac.compare_digest(generated, razorpay_signature)
    except Exception as exc:
        logger.error("Signature verification error: %s", exc)
        return False


# ── Webhook signature verification ───────────────────────────────────────────

def verify_webhook_signature(payload_body: bytes, signature: str) -> bool:
    """
    Verify the Razorpay-Signature header on an incoming webhook.

    Razorpay signs the raw POST body with HMAC-SHA256 using RAZORPAY_WEBHOOK_SECRET.
    """
    if not settings.RAZORPAY_WEBHOOK_SECRET:
        logger.warning("RAZORPAY_WEBHOOK_SECRET not set — skipping webhook verification")
        return False
    try:
        secret = settings.RAZORPAY_WEBHOOK_SECRET.encode()
        generated = hmac.new(secret, payload_body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(generated, signature)
    except Exception as exc:
        logger.error("Webhook signature error: %s", exc)
        return False
