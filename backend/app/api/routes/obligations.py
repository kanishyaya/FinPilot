"""
Obligation routes — all protected by JWT authentication.

The authenticated user's ID is taken from the JWT token, so users can
only ever see and modify their own financial records.

Endpoints:
  GET    /api/obligations             — list all obligations (filterable by status)
  POST   /api/obligations             — create a new obligation
  GET    /api/obligations/{id}        — get one obligation
  PUT    /api/obligations/{id}        — update an obligation
  DELETE /api/obligations/{id}        — delete an obligation
  PATCH  /api/obligations/{id}/status — quick-update status only

  GET    /api/obligations/{id}/reminders         — list reminders
  POST   /api/obligations/{id}/reminders         — create reminder
  DELETE /api/obligations/{id}/reminders/{rid}   — delete reminder

  GET    /api/obligations/{id}/payments          — list payment history
  POST   /api/obligations/{id}/payments          — record a payment
"""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.models.obligation import StatusEnum
from app.schemas.obligation import ObligationCreate, ObligationUpdate, ObligationOut
from app.schemas.reminder import ReminderCreate, ReminderOut
from app.schemas.payment_history import PaymentHistoryCreate, PaymentHistoryOut
from app.crud import obligation as crud
from app.crud import reminder as reminder_crud
from app.crud import payment_history as ph_crud
from app.models.reminder import Reminder

router = APIRouter(prefix="/obligations", tags=["Obligations"])


def _get_obligation_or_404(obligation_id: int, current_user: User, db: Session):
    """
    Fetch an obligation by ID, ensuring it belongs to current_user.
    Raises 404 if not found (deliberately vague — we don't reveal other users' data).
    """
    ob = crud.get_obligation(db, obligation_id, current_user.id)
    if not ob:
        raise HTTPException(status_code=404, detail="Obligation not found")
    return ob


# ── Obligations CRUD ─────────────────────────────────────────────────────────

@router.get("", response_model=list[ObligationOut])
def list_obligations(
    status: StatusEnum | None = Query(None, description="Filter by status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return all obligations for the logged-in user, optionally filtered by status."""
    return crud.get_obligations(db, current_user.id, status)


@router.post("", response_model=ObligationOut, status_code=status.HTTP_201_CREATED)
def create_obligation(
    data: ObligationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a new financial obligation (EMI, bill, SIP, etc.)."""
    return crud.create_obligation(db, data, current_user.id)


@router.get("/{obligation_id}", response_model=ObligationOut)
def get_obligation(
    obligation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get a single obligation by ID."""
    return _get_obligation_or_404(obligation_id, current_user, db)


@router.put("/{obligation_id}", response_model=ObligationOut)
def update_obligation(
    obligation_id: int,
    data: ObligationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update any fields of an obligation."""
    ob = _get_obligation_or_404(obligation_id, current_user, db)
    return crud.update_obligation(db, ob, data)


@router.patch("/{obligation_id}/status", response_model=ObligationOut)
def update_status(
    obligation_id: int,
    new_status: StatusEnum = Query(..., description="New status value"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Quick-update just the status of an obligation (Upcoming → Paid, etc.)."""
    ob = _get_obligation_or_404(obligation_id, current_user, db)
    ob.status = new_status
    db.commit()
    db.refresh(ob)
    return ob


@router.delete("/{obligation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_obligation(
    obligation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Permanently delete an obligation and all related reminders/payment history."""
    ob = _get_obligation_or_404(obligation_id, current_user, db)
    crud.delete_obligation(db, ob)


# ── Reminders ────────────────────────────────────────────────────────────────

@router.get("/{obligation_id}/reminders", response_model=list[ReminderOut])
def list_reminders(
    obligation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_obligation_or_404(obligation_id, current_user, db)
    return reminder_crud.get_reminders(db, obligation_id)


@router.post(
    "/{obligation_id}/reminders",
    response_model=ReminderOut,
    status_code=status.HTTP_201_CREATED,
)
def create_reminder(
    obligation_id: int,
    data: ReminderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_obligation_or_404(obligation_id, current_user, db)
    return reminder_crud.create_reminder(db, data, obligation_id)


@router.delete(
    "/{obligation_id}/reminders/{reminder_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_reminder(
    obligation_id: int,
    reminder_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_obligation_or_404(obligation_id, current_user, db)
    reminder = db.get(Reminder, reminder_id)
    if not reminder or reminder.obligation_id != obligation_id:
        raise HTTPException(status_code=404, detail="Reminder not found")
    reminder_crud.delete_reminder(db, reminder)


# ── Payment History ───────────────────────────────────────────────────────────

@router.get("/{obligation_id}/payments", response_model=list[PaymentHistoryOut])
def list_payments(
    obligation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_obligation_or_404(obligation_id, current_user, db)
    return ph_crud.get_payment_history(db, obligation_id)


@router.post(
    "/{obligation_id}/payments",
    response_model=PaymentHistoryOut,
    status_code=status.HTTP_201_CREATED,
)
def record_payment(
    obligation_id: int,
    data: PaymentHistoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ob = _get_obligation_or_404(obligation_id, current_user, db)
    return ph_crud.record_payment(db, data, obligation_id, ob)
