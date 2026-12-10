"""
CRUD helpers for Phase 8 payment gateway.

All DB mutations live here; routes stay thin.
"""
from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models.payment_history import PaymentHistory, PaymentStatusEnum
from app.models.razorpay_order import RazorpayOrder, OrderStatusEnum
from app.models.obligation import Obligation, StatusEnum


# ── Order management ──────────────────────────────────────────────────────────

def create_pending_order(
    db: Session,
    *,
    user_id: int,
    obligation_id: int,
    razorpay_order_id: str,
    amount_inr: Decimal,
    currency: str = "INR",
) -> tuple[RazorpayOrder, PaymentHistory]:
    """
    Persist a pending RazorpayOrder row and an 'initiated' PaymentHistory row
    atomically.  The payment_history row acts as the canonical record; its
    status will be updated to 'success' or 'failed' after verification.
    """
    # Create an initiated payment history row (not yet confirmed)
    ph = PaymentHistory(
        obligation_id=obligation_id,
        amount_paid=amount_inr,
        paid_on=None,             # filled in on success
        payment_method=None,      # filled in by Razorpay response
        razorpay_order_id=razorpay_order_id,
        payment_status=PaymentStatusEnum.initiated,
    )
    db.add(ph)
    db.flush()   # get ph.id before committing

    order = RazorpayOrder(
        razorpay_order_id=razorpay_order_id,
        user_id=user_id,
        obligation_id=obligation_id,
        amount_paise=int(amount_inr * 100),
        amount_inr=amount_inr,
        currency=currency,
        status=OrderStatusEnum.pending,
        payment_history_id=ph.id,
    )
    db.add(order)
    db.commit()
    db.refresh(ph)
    db.refresh(order)
    return order, ph


def get_pending_order(db: Session, razorpay_order_id: str) -> RazorpayOrder | None:
    return (
        db.query(RazorpayOrder)
        .filter(RazorpayOrder.razorpay_order_id == razorpay_order_id)
        .first()
    )


# ── Payment verification & status update ─────────────────────────────────────

def mark_payment_success(
    db: Session,
    *,
    order: RazorpayOrder,
    razorpay_payment_id: str,
    razorpay_signature: str,
    payment_method: str | None = None,
) -> PaymentHistory:
    """
    Called only after signature verification passes.
    Updates both RazorpayOrder and PaymentHistory, then marks the obligation paid.
    """
    now = datetime.now(timezone.utc)

    # Update the PaymentHistory row
    ph: PaymentHistory = db.get(PaymentHistory, order.payment_history_id)
    ph.razorpay_payment_id = razorpay_payment_id
    ph.razorpay_signature = razorpay_signature
    ph.payment_status = PaymentStatusEnum.success
    ph.paid_on = date.today()
    ph.payment_method = payment_method or "razorpay"
    ph.transaction_ref = razorpay_payment_id
    ph.verified_at = now

    # Update the order
    order.status = OrderStatusEnum.paid
    order.updated_at = now

    # Mark the obligation as paid
    ob: Obligation = db.get(Obligation, order.obligation_id)
    if ob:
        ob.status = StatusEnum.paid

    db.commit()
    db.refresh(ph)
    return ph


def mark_payment_failed(
    db: Session,
    *,
    order: RazorpayOrder,
    reason: str = "Payment failed or signature mismatch",
) -> PaymentHistory:
    """Mark a payment as failed (bad signature, user cancelled, etc.)."""
    now = datetime.now(timezone.utc)

    ph: PaymentHistory = db.get(PaymentHistory, order.payment_history_id)
    if ph:
        ph.payment_status = PaymentStatusEnum.failed
        ph.note = reason
        ph.verified_at = now

    order.status = OrderStatusEnum.failed
    order.updated_at = now

    db.commit()
    if ph:
        db.refresh(ph)
    return ph


# ── Listing helpers ───────────────────────────────────────────────────────────

def get_all_payments_for_user(db: Session, user_id: int) -> list[PaymentHistory]:
    """Return all PaymentHistory rows belonging to the user, newest first."""
    return (
        db.query(PaymentHistory)
        .join(Obligation, Obligation.id == PaymentHistory.obligation_id)
        .filter(Obligation.user_id == user_id)
        .order_by(PaymentHistory.recorded_at.desc())
        .all()
    )


def get_payments_for_obligation(db: Session, obligation_id: int) -> list[PaymentHistory]:
    return (
        db.query(PaymentHistory)
        .filter(PaymentHistory.obligation_id == obligation_id)
        .order_by(PaymentHistory.recorded_at.desc())
        .all()
    )
