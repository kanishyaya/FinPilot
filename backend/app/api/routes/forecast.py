"""
Phase 7 — Cash Flow Forecast endpoint.

GET /api/forecast
  Returns weekly/monthly projections, a 30-day daily chart, high-value upcoming
  payments, and AI-generated financial insights — all scoped to the authenticated
  user's actual data.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.category import Category
from app.models.obligation import Obligation
from app.models.payment_history import PaymentHistory
from app.models.user import User
from app.schemas.forecast import ForecastResponse
from app.forecasting.engine import ForecastEngine
from app.forecasting.insights import generate_insights

router = APIRouter(prefix="/forecast", tags=["Forecast"])


@router.get("", response_model=ForecastResponse)
def get_forecast(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ForecastResponse:
    """
    Return a comprehensive cash flow forecast and financial insights for the
    authenticated user. All data is sourced exclusively from the user's own records.
    """
    user_id = current_user.id

    # ── Fetch user's obligations ──────────────────────────────────────────────
    obligations = (
        db.query(Obligation)
        .filter(Obligation.user_id == user_id)
        .order_by(Obligation.due_date)
        .all()
    )

    # ── Preload categories ────────────────────────────────────────────────────
    cat_ids = {o.category_id for o in obligations if o.category_id}
    category_map: dict[int, Category] = {}
    if cat_ids:
        cats = db.query(Category).filter(Category.id.in_(cat_ids)).all()
        category_map = {c.id: c for c in cats}

    # ── Fetch recent payment history (last 90 records) ────────────────────────
    payment_history = (
        db.query(PaymentHistory)
        .join(Obligation, PaymentHistory.obligation_id == Obligation.id)
        .filter(Obligation.user_id == user_id)
        .order_by(PaymentHistory.paid_on.desc())
        .limit(90)
        .all()
    )

    # ── Run forecasting engine ────────────────────────────────────────────────
    engine = ForecastEngine(obligations, category_map)

    weekly   = engine.weekly_forecast(weeks=8)
    monthly  = engine.monthly_forecast(months=6)
    daily_30 = engine.cash_flow_by_day(days=30)
    high_val = engine.high_value_upcoming(top_n=5, days=60)

    # ── Generate insights ─────────────────────────────────────────────────────
    insights = generate_insights(obligations, payment_history, category_map)

    return ForecastResponse(
        weekly=weekly,
        monthly=monthly,
        daily_30=daily_30,
        high_value_upcoming=high_val,
        insights=insights,
    )
