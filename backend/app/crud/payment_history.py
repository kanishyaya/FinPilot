from sqlalchemy.orm import Session
from app.models.payment_history import PaymentHistory
from app.models.obligation import Obligation, StatusEnum
from app.schemas.payment_history import PaymentHistoryCreate


def get_payment_history(db: Session, obligation_id: int) -> list[PaymentHistory]:
    return (
        db.query(PaymentHistory)
        .filter(PaymentHistory.obligation_id == obligation_id)
        .order_by(PaymentHistory.paid_on.desc())
        .all()
    )


def record_payment(db: Session, data: PaymentHistoryCreate, obligation_id: int, db_obligation: Obligation) -> PaymentHistory:
    record = PaymentHistory(**data.model_dump(), obligation_id=obligation_id)
    db.add(record)
    # Mark the obligation as paid
    db_obligation.status = StatusEnum.paid
    db.commit()
    db.refresh(record)
    return record
