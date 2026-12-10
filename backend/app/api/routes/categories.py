"""
Category routes — all protected by JWT authentication.

Users manage their own custom categories (EMI, Bills, SIP, Insurance, etc.)
which are then attached to obligations.

Endpoints:
  GET    /api/categories          — list user's categories
  POST   /api/categories          — create a new category
  PUT    /api/categories/{id}     — update a category
  DELETE /api/categories/{id}     — delete a category
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.category import CategoryCreate, CategoryUpdate, CategoryOut
from app.crud import category as crud

router = APIRouter(prefix="/categories", tags=["Categories"])


def _get_category_or_404(category_id: int, current_user: User, db: Session):
    category = crud.get_category(db, category_id, current_user.id)
    if not category:
        raise HTTPException(status_code=404, detail="Category not found")
    return category


@router.get("", response_model=list[CategoryOut])
def list_categories(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return all categories owned by the logged-in user."""
    return crud.get_categories(db, current_user.id)


@router.post("", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    data: CategoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a new category for the logged-in user."""
    return crud.create_category(db, data, current_user.id)


@router.put("/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    data: CategoryUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update an existing category."""
    category = _get_category_or_404(category_id, current_user, db)
    return crud.update_category(db, category, data)


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a category. Associated obligations will have category_id set to NULL."""
    category = _get_category_or_404(category_id, current_user, db)
    crud.delete_category(db, category)
