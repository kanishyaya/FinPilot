from sqlalchemy.orm import Session
from app.models.reminder import Reminder
from app.schemas.reminder import ReminderCreate


def get_reminders(db: Session, obligation_id: int) -> list[Reminder]:
    return db.query(Reminder).filter(Reminder.obligation_id == obligation_id).all()


def create_reminder(db: Session, data: ReminderCreate, obligation_id: int) -> Reminder:
    reminder = Reminder(**data.model_dump(), obligation_id=obligation_id)
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return reminder


def delete_reminder(db: Session, reminder: Reminder) -> None:
    db.delete(reminder)
    db.commit()
