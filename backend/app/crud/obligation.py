from sqlalchemy.orm import Session
from app.models.obligation import Obligation, StatusEnum
from app.schemas.obligation import ObligationCreate, ObligationUpdate


def get_obligations(db: Session, user_id: int, status: StatusEnum | None = None) -> list[Obligation]:
    q = db.query(Obligation).filter(Obligation.user_id == user_id)
    if status:
        q = q.filter(Obligation.status == status)
    return q.order_by(Obligation.due_date).all()


def get_obligation(db: Session, obligation_id: int, user_id: int) -> Obligation | None:
    return db.query(Obligation).filter(
        Obligation.id == obligation_id, Obligation.user_id == user_id
    ).first()


def create_obligation(db: Session, data: ObligationCreate, user_id: int) -> Obligation:
    obligation = Obligation(**data.model_dump(), user_id=user_id)
    db.add(obligation)
    db.commit()
    db.refresh(obligation)
    return obligation


def update_obligation(db: Session, obligation: Obligation, data: ObligationUpdate) -> Obligation:
    for field, value in data.model_dump(exclude_none=True).items():
        setattr(obligation, field, value)
    db.commit()
    db.refresh(obligation)
    return obligation


def delete_obligation(db: Session, obligation: Obligation) -> None:
    db.delete(obligation)
    db.commit()
