from sqlalchemy import String, Integer, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    icon: Mapped[str] = mapped_column(String(50), default="💳")
    color: Mapped[str] = mapped_column(String(20), default="#6366f1")

    # Relationships
    user: Mapped["User"] = relationship(back_populates="categories")
    obligations: Mapped[list["Obligation"]] = relationship(back_populates="category")
