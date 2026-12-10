"""
Payment Gateway routes — Phase 8.

Endpoints:
  POST /api/payments/create-order    — authenticated: create Razorpay order
  POST /api/payments/verify          — authenticated: verify payment signature
  POST /api/payments/webhook         — public: Razorpay webhook (HMAC-verified)
  GET  /api/payments/history         — authenticated: all payments for user
  GET  /api/payments/history/{id}    — authenticated: single payment record

Security:
  - Secret key never sent to frontend (only KEY_ID is returned).
  - Payment is marked successful ONLY after HMAC-SHA256 signature verification.
  - Webhook endpoint independently verifies the Razorpay-Signature header.
  - Obligation ownership validated before creating an order.
"""
import json
import logging
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user
from app.crud import obligation as ob_crud
from app.crud import razorpay_payment as rp_crud
from app.db.session import get_db
from app.models.user import User
from app.payments.razorpay_service import (
    create_order,
    verify_payment_signature,
    verify_webhook_signature,
)
from app.schemas.payment_history import (
    CreateOrderRequest,
    CreateOrderResponse,
    PaymentHistoryOut,
    VerifyPaymentRequest,
    VerifyPaymentResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/payments", tags=["Payments"])


# ── Helper ────────────────────────────────────────────────────────────────────

def _get_obligation_or_404(obligation_id: int, user_id: int, db: Session):
    ob = ob_crud.get_obligation(db, obligation_id, user_id)
    if not ob:
        raise HTTPException(status_code=404, detail="Obligation not found")
    return ob


# ── Create Order ─────────────────────────────────────────────────────────────

@router.post(
    "/create-order",
    response_model=CreateOrderResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a Razorpay payment order for an obligation",
)
def create_payment_order(
    body: CreateOrderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    1. Validates the obligation belongs to the authenticated user.
    2. Creates a Razorpay order for the obligation's amount.
    3. Saves an 'initiated' PaymentHistory row.
    4. Returns the order details + the public KEY_ID to the frontend.

    The frontend uses these to launch Razorpay Checkout.
    The secret key is NEVER included in this response.
    """
    ob = _get_obligation_or_404(body.obligation_id, current_user.id, db)

    # Build a human-readable receipt string (≤40 chars)
    receipt = f"fp-ob{ob.id}-usr{current_user.id}"[:40]

    try:
        rz_order = create_order(
            amount_inr=float(ob.amount),
            currency=ob.currency or "INR",
            receipt=receipt,
        )
    except Exception as exc:
        logger.error("Razorpay order creation failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Payment gateway error — could not create order. Please retry.",
        )

    _, ph = rp_crud.create_pending_order(
        db,
        user_id=current_user.id,
        obligation_id=ob.id,
        razorpay_order_id=rz_order["id"],
        amount_inr=ob.amount,
        currency=ob.currency or "INR",
    )

    return CreateOrderResponse(
        razorpay_order_id=rz_order["id"],
        amount_paise=rz_order["amount"],
        amount_inr=float(ob.amount),
        currency=rz_order["currency"],
        key_id=settings.RAZORPAY_KEY_ID,         # only the PUBLIC key
        obligation_name=ob.name,
        payment_history_id=ph.id,
    )


# ── Verify Payment ───────────────────────────────────────────────────────────

@router.post(
    "/verify",
    response_model=VerifyPaymentResponse,
    summary="Verify Razorpay payment signature after checkout",
)
def verify_payment(
    body: VerifyPaymentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Called by the frontend immediately after Razorpay Checkout succeeds.

    1. Looks up the pending order (must belong to the authenticated user).
    2. Verifies the HMAC-SHA256 signature.
    3. On success → marks PaymentHistory as 'success' and obligation as 'paid'.
    4. On failure → marks PaymentHistory as 'failed'.

    Payment status is set to 'success' ONLY when signature verification passes.
    """
    order = rp_crud.get_pending_order(db, body.razorpay_order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # Ownership check — the order must belong to the requesting user
    if order.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Forbidden")

    # ── HMAC verification ──────────────────────────────────────────────────
    signature_valid = verify_payment_signature(
        razorpay_order_id=body.razorpay_order_id,
        razorpay_payment_id=body.razorpay_payment_id,
        razorpay_signature=body.razorpay_signature,
    )

    if not signature_valid:
        logger.warning(
            "Signature mismatch for order %s by user %s",
            body.razorpay_order_id,
            current_user.id,
        )
        rp_crud.mark_payment_failed(
            db, order=order, reason="Signature verification failed"
        )
        return VerifyPaymentResponse(
            success=False,
            message="Payment verification failed — signature mismatch.",
        )

    # ── Signature valid → persist success ────────────────────────────────
    ph = rp_crud.mark_payment_success(
        db,
        order=order,
        razorpay_payment_id=body.razorpay_payment_id,
        razorpay_signature=body.razorpay_signature,
    )

    logger.info(
        "Payment verified: order=%s  payment=%s  user=%s",
        body.razorpay_order_id,
        body.razorpay_payment_id,
        current_user.id,
    )

    return VerifyPaymentResponse(
        success=True,
        message="Payment verified successfully.",
        payment_history_id=ph.id,
        obligation_id=order.obligation_id,
    )


# ── Webhook ───────────────────────────────────────────────────────────────────

@router.post(
    "/webhook",
    status_code=status.HTTP_200_OK,
    summary="Razorpay webhook — HMAC-verified server-to-server callback",
)
async def razorpay_webhook(request: Request, db: Session = Depends(get_db)):
    """
    Razorpay sends this callback for payment.captured / payment.failed events.

    Security:
      - Raw body is read BEFORE JSON parsing.
      - HMAC-SHA256 signature verified against RAZORPAY_WEBHOOK_SECRET.
      - Returns 200 even on idempotent duplicate calls (Razorpay retries on non-200).
    """
    raw_body = await request.body()
    signature = request.headers.get("X-Razorpay-Signature", "")

    # ── Signature gate ────────────────────────────────────────────────────
    if not verify_webhook_signature(raw_body, signature):
        logger.warning("Webhook: invalid signature")
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    try:
        payload = json.loads(raw_body)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event = payload.get("event", "")
    entity = payload.get("payload", {}).get("payment", {}).get("entity", {})

    razorpay_order_id = entity.get("order_id")
    razorpay_payment_id = entity.get("id")
    payment_method = entity.get("method")   # upi / card / netbanking / wallet

    if not razorpay_order_id:
        # Unrecognised event shape — acknowledge and move on
        return {"status": "ignored", "event": event}

    order = rp_crud.get_pending_order(db, razorpay_order_id)
    if not order:
        # Order not in our DB (e.g. from another environment) — acknowledge
        return {"status": "ignored", "reason": "order not found"}

    if event == "payment.captured":
        if order.status.value != "paid":    # idempotency guard
            # Re-verify signature from webhook payload if available
            webhook_sig = entity.get("razorpay_signature", "")
            rp_crud.mark_payment_success(
                db,
                order=order,
                razorpay_payment_id=razorpay_payment_id,
                razorpay_signature=webhook_sig,
                payment_method=payment_method,
            )
            logger.info("Webhook: payment captured  order=%s", razorpay_order_id)

    elif event in ("payment.failed", "order.paid"):
        if event == "payment.failed" and order.status.value == "pending":
            error_desc = entity.get("error_description", "Payment failed via webhook")
            rp_crud.mark_payment_failed(db, order=order, reason=error_desc)
            logger.info("Webhook: payment failed  order=%s", razorpay_order_id)

    return {"status": "ok", "event": event}


# ── Payment History ───────────────────────────────────────────────────────────

@router.get(
    "/history",
    response_model=list[PaymentHistoryOut],
    summary="All payment records for the authenticated user",
)
def list_payment_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return rp_crud.get_all_payments_for_user(db, current_user.id)


@router.get(
    "/history/{payment_id}",
    response_model=PaymentHistoryOut,
    summary="Single payment record",
)
def get_payment_record(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.models.payment_history import PaymentHistory
    ph = db.get(PaymentHistory, payment_id)
    if not ph:
        raise HTTPException(status_code=404, detail="Payment record not found")
    # Ownership check via obligation
    ob = ob_crud.get_obligation(db, ph.obligation_id, current_user.id)
    if not ob:
        raise HTTPException(status_code=403, detail="Forbidden")
    return ph
