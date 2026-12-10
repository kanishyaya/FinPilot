"""
Dashboard summary endpoint.

Computes aggregated financial statistics from the user's obligations:
  - Counts and totals by status (upcoming / paid / overdue)
  - Monthly expense breakdown for the current rolling 6 months
  - Category breakdown (name, icon, total, count)
  - Next 10 upcoming/overdue obligations sorted by due_date
"""
from datetime import date, timedelta
from decimal import Decimal
from collections import defaultdict
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.models.obligation import Obligation, StatusEnum
from app.models.category import Category
from pydantic import BaseModel

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


class ObligationMini(BaseModel):
    id: int
    name: str
    amount: Decimal
    currency: str
    due_date: date
    status: str
    frequency: str
    category_name: str | None = None
    category_icon: str | None = None

    model_config = {"from_attributes": True}


class MonthlyPoint(BaseModel):
    month: str        # e.g. "Jan 25"
    total: float
    upcoming: float
    paid: float
    overdue: float


class CategoryBreakdown(BaseModel):
    category_id: int | None
    name: str
    icon: str
    total: float
    count: int


class DashboardSummary(BaseModel):
    # Totals
    total_upcoming: float
    total_paid: float
    total_overdue: float
    count_upcoming: int
    count_paid: int
    count_overdue: int
    # Next payments
    next_obligations: list[ObligationMini]
    # Charts
    monthly_breakdown: list[MonthlyPoint]
    category_breakdown: list[CategoryBreakdown]


@router.get("/summary", response_model=DashboardSummary)
def get_dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return aggregated dashboard data for the authenticated user."""
    obligations = (
        db.query(Obligation)
        .filter(Obligation.user_id == current_user.id)
        .order_by(Obligation.due_date)
        .all()
    )

    # Preload categories
    cat_map: dict[int, Category] = {}
    cat_ids = {o.category_id for o in obligations if o.category_id}
    if cat_ids:
        cats = db.query(Category).filter(Category.id.in_(cat_ids)).all()
        cat_map = {c.id: c for c in cats}

    # Status totals
    upcoming = [o for o in obligations if o.status == StatusEnum.upcoming]
    paid     = [o for o in obligations if o.status == StatusEnum.paid]
    overdue  = [o for o in obligations if o.status == StatusEnum.overdue]

    def total(lst):
        return float(sum(o.amount for o in lst))

    # Next obligations (upcoming + overdue, sorted by date, limit 10)
    next_obs = sorted(upcoming + overdue, key=lambda o: o.due_date)[:10]
    next_minis = []
    for o in next_obs:
        cat = cat_map.get(o.category_id) if o.category_id else None
        next_minis.append(ObligationMini(
            id=o.id,
            name=o.name,
            amount=o.amount,
            currency=o.currency,
            due_date=o.due_date,
            status=o.status.value,
            frequency=o.frequency.value,
            category_name=cat.name if cat else None,
            category_icon=cat.icon if cat else None,
        ))

    # Monthly breakdown — rolling 6 months window (calendar-correct arithmetic)
    today = date.today()
    unique_months = []
    year, month = today.year, today.month
    for _ in range(6):
        unique_months.append((year, month))
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    unique_months = list(reversed(unique_months))

    monthly_points = []
    for (y, m) in unique_months:
        label = date(y, m, 1).strftime("%b %y")
        mo_obs = [o for o in obligations if o.due_date.year == y and o.due_date.month == m]
        monthly_points.append(MonthlyPoint(
            month=label,
            total=float(sum(o.amount for o in mo_obs)),
            upcoming=float(sum(o.amount for o in mo_obs if o.status == StatusEnum.upcoming)),
            paid=float(sum(o.amount for o in mo_obs if o.status == StatusEnum.paid)),
            overdue=float(sum(o.amount for o in mo_obs if o.status == StatusEnum.overdue)),
        ))

    # Category breakdown
    cat_totals: dict = defaultdict(lambda: {"total": 0.0, "count": 0, "name": "Uncategorized", "icon": "📦"})
    for o in obligations:
        key = o.category_id  # None = uncategorized
        cat_totals[key]["total"] += float(o.amount)
        cat_totals[key]["count"] += 1
        if o.category_id and o.category_id in cat_map:
            cat = cat_map[o.category_id]
            cat_totals[key]["name"] = cat.name
            cat_totals[key]["icon"] = cat.icon or "📦"

    category_breakdown = [
        CategoryBreakdown(
            category_id=k,
            name=v["name"],
            icon=v["icon"],
            total=v["total"],
            count=v["count"],
        )
        for k, v in sorted(cat_totals.items(), key=lambda x: -x[1]["total"])
    ]

    return DashboardSummary(
        total_upcoming=total(upcoming),
        total_paid=total(paid),
        total_overdue=total(overdue),
        count_upcoming=len(upcoming),
        count_paid=len(paid),
        count_overdue=len(overdue),
        next_obligations=next_minis,
        monthly_breakdown=monthly_points,
        category_breakdown=category_breakdown,
    )
