"""
Analytics overview endpoint — Phase 9.

GET /api/analytics/overview

Returns 8 sections of aggregated financial analytics sourced exclusively
from real DB records (zero mock data):

  1. category_spending      — all-time + last-30-day totals per category
  2. monthly_liability_trend— 12-month rolling breakdown (upcoming/paid/overdue/recurring/one-time)
  3. payment_history_stats  — success rate, total paid, avg payment, method breakdown
  4. expense_summary        — total obligations, recurring monthly burden, largest/smallest/avg
  5. recurring_obligations  — list with monthly-equivalent calculations
  6. payment_trend          — 12 months of actual paid amounts from payment_history table
  7. status_distribution    — count + amount percentages for upcoming/paid/overdue
  8. top_obligations        — top 5 obligations sorted by amount
"""
import json
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.category import Category
from app.models.obligation import FrequencyEnum, Obligation, StatusEnum
from app.models.payment_history import PaymentHistory, PaymentStatusEnum
from app.models.user import User

router = APIRouter(prefix="/analytics", tags=["Analytics"])


# ── Pydantic response models ──────────────────────────────────────────────────

class CategorySpend(BaseModel):
    category_id: int | None
    name: str
    icon: str
    total_all_time: float
    total_last_30d: float
    count: int


class MonthlyLiabilityPoint(BaseModel):
    month: str        # "Jan 25"
    total: float
    upcoming: float
    paid: float
    overdue: float
    recurring: float
    one_time: float


class MethodBreakdown(BaseModel):
    method: str
    count: int
    total: float


class PaymentHistoryStats(BaseModel):
    total_payments: int
    successful_payments: int
    failed_payments: int
    success_rate: float          # 0–100
    total_paid: float
    avg_payment: float
    method_breakdown: list[MethodBreakdown]


class ExpenseSummary(BaseModel):
    total_obligations: int
    total_amount: float
    recurring_monthly_burden: float   # monthly-equivalent of all recurring obligations
    largest_obligation: float
    smallest_obligation: float
    avg_obligation: float


class RecurringObligation(BaseModel):
    id: int
    name: str
    amount: float
    frequency: str
    monthly_equivalent: float
    status: str
    category_name: str | None
    category_icon: str | None


class PaymentTrendPoint(BaseModel):
    month: str
    amount_paid: float
    count: int


class StatusDist(BaseModel):
    status: str
    count: int
    total_amount: float
    count_pct: float
    amount_pct: float


class TopObligation(BaseModel):
    id: int
    name: str
    amount: float
    currency: str
    frequency: str
    status: str
    category_name: str | None
    category_icon: str | None


class AnalyticsOverview(BaseModel):
    category_spending: list[CategorySpend]
    monthly_liability_trend: list[MonthlyLiabilityPoint]
    payment_history_stats: PaymentHistoryStats
    expense_summary: ExpenseSummary
    recurring_obligations: list[RecurringObligation]
    payment_trend: list[PaymentTrendPoint]
    status_distribution: list[StatusDist]
    top_obligations: list[TopObligation]


# ── Helpers ───────────────────────────────────────────────────────────────────

RECURRING_FREQUENCIES = {FrequencyEnum.weekly, FrequencyEnum.monthly, FrequencyEnum.quarterly, FrequencyEnum.yearly}

MONTHLY_EQUIV = {
    FrequencyEnum.weekly:    Decimal("52") / Decimal("12"),
    FrequencyEnum.monthly:   Decimal("1"),
    FrequencyEnum.quarterly: Decimal("1") / Decimal("3"),
    FrequencyEnum.yearly:    Decimal("1") / Decimal("12"),
    FrequencyEnum.one_time:  Decimal("0"),
}


def _monthly_equivalent(amount: Decimal, frequency: FrequencyEnum) -> float:
    return float(amount * MONTHLY_EQUIV.get(frequency, Decimal("0")))


def _rolling_12_months() -> list[tuple[int, int]]:
    """Return (year, month) tuples for the last 12 calendar months."""
    today = date.today()
    months = []
    year, month = today.year, today.month
    for _ in range(12):
        months.append((year, month))
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    return list(reversed(months))


# ── Route ─────────────────────────────────────────────────────────────────────

@router.get("/overview", response_model=AnalyticsOverview)
def get_analytics_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return comprehensive analytics for the authenticated user."""

    # ── Fetch all obligations for this user ───────────────────────────────────
    obligations: list[Obligation] = (
        db.query(Obligation)
        .filter(Obligation.user_id == current_user.id)
        .all()
    )

    # Preload categories
    cat_ids = {o.category_id for o in obligations if o.category_id}
    cat_map: dict[int, Category] = {}
    if cat_ids:
        cats = db.query(Category).filter(Category.id.in_(cat_ids)).all()
        cat_map = {c.id: c for c in cats}

    # Fetch all payment_history records for this user's obligations
    ob_ids = [o.id for o in obligations]
    payments: list[PaymentHistory] = []
    if ob_ids:
        payments = (
            db.query(PaymentHistory)
            .filter(PaymentHistory.obligation_id.in_(ob_ids))
            .all()
        )

    today = date.today()
    cutoff_30d = today - timedelta(days=30)

    # ── 1. Category Spending ──────────────────────────────────────────────────
    cat_data: dict = defaultdict(lambda: {"total": 0.0, "last30": 0.0, "count": 0,
                                           "name": "Uncategorized", "icon": "📦"})
    for o in obligations:
        key = o.category_id
        cat_data[key]["total"] += float(o.amount)
        cat_data[key]["count"] += 1
        if o.due_date >= cutoff_30d:
            cat_data[key]["last30"] += float(o.amount)
        if o.category_id and o.category_id in cat_map:
            c = cat_map[o.category_id]
            cat_data[key]["name"] = c.name
            cat_data[key]["icon"] = c.icon or "📦"

    category_spending = [
        CategorySpend(
            category_id=k,
            name=v["name"],
            icon=v["icon"],
            total_all_time=v["total"],
            total_last_30d=v["last30"],
            count=v["count"],
        )
        for k, v in sorted(cat_data.items(), key=lambda x: -x[1]["total"])
    ]

    # ── 2. Monthly Liability Trend (12 months) ────────────────────────────────
    rolling = _rolling_12_months()
    monthly_trend = []
    for (y, m) in rolling:
        mo_obs = [o for o in obligations if o.due_date.year == y and o.due_date.month == m]
        monthly_trend.append(MonthlyLiabilityPoint(
            month=date(y, m, 1).strftime("%b %y"),
            total=float(sum(o.amount for o in mo_obs)),
            upcoming=float(sum(o.amount for o in mo_obs if o.status == StatusEnum.upcoming)),
            paid=float(sum(o.amount for o in mo_obs if o.status == StatusEnum.paid)),
            overdue=float(sum(o.amount for o in mo_obs if o.status == StatusEnum.overdue)),
            recurring=float(sum(o.amount for o in mo_obs if o.frequency in RECURRING_FREQUENCIES)),
            one_time=float(sum(o.amount for o in mo_obs if o.frequency == FrequencyEnum.one_time)),
        ))

    # ── 3. Payment History Stats ──────────────────────────────────────────────
    total_pmts = len(payments)
    successful = [p for p in payments if p.payment_status == PaymentStatusEnum.success]
    failed = [p for p in payments if p.payment_status == PaymentStatusEnum.failed]
    total_paid_amt = float(sum(p.amount_paid for p in successful))
    avg_payment = total_paid_amt / len(successful) if successful else 0.0
    success_rate = (len(successful) / total_pmts * 100) if total_pmts else 0.0

    method_counts: dict = defaultdict(lambda: {"count": 0, "total": 0.0})
    for p in successful:
        m_key = p.payment_method or "unknown"
        method_counts[m_key]["count"] += 1
        method_counts[m_key]["total"] += float(p.amount_paid)

    payment_history_stats = PaymentHistoryStats(
        total_payments=total_pmts,
        successful_payments=len(successful),
        failed_payments=len(failed),
        success_rate=round(success_rate, 2),
        total_paid=total_paid_amt,
        avg_payment=round(avg_payment, 2),
        method_breakdown=[
            MethodBreakdown(method=k, count=v["count"], total=v["total"])
            for k, v in sorted(method_counts.items(), key=lambda x: -x[1]["total"])
        ],
    )

    # ── 4. Expense Summary ────────────────────────────────────────────────────
    amounts = [float(o.amount) for o in obligations]
    recurring_burden = sum(
        _monthly_equivalent(o.amount, o.frequency)
        for o in obligations
        if o.frequency in RECURRING_FREQUENCIES
    )
    expense_summary = ExpenseSummary(
        total_obligations=len(obligations),
        total_amount=sum(amounts),
        recurring_monthly_burden=round(recurring_burden, 2),
        largest_obligation=max(amounts, default=0.0),
        smallest_obligation=min(amounts, default=0.0),
        avg_obligation=round(sum(amounts) / len(amounts), 2) if amounts else 0.0,
    )

    # ── 5. Recurring Obligations ──────────────────────────────────────────────
    recurring_obs = [o for o in obligations if o.frequency in RECURRING_FREQUENCIES]
    recurring_obligations = [
        RecurringObligation(
            id=o.id,
            name=o.name,
            amount=float(o.amount),
            frequency=o.frequency.value,
            monthly_equivalent=round(_monthly_equivalent(o.amount, o.frequency), 2),
            status=o.status.value,
            category_name=cat_map[o.category_id].name if o.category_id and o.category_id in cat_map else None,
            category_icon=cat_map[o.category_id].icon if o.category_id and o.category_id in cat_map else None,
        )
        for o in sorted(recurring_obs, key=lambda x: -x.amount)
    ]

    # ── 6. Payment Trend (12 months of actual paid amounts) ───────────────────
    payment_trend = []
    for (y, m) in rolling:
        mo_pmts = [
            p for p in successful
            if p.paid_on and p.paid_on.year == y and p.paid_on.month == m
        ]
        payment_trend.append(PaymentTrendPoint(
            month=date(y, m, 1).strftime("%b %y"),
            amount_paid=round(float(sum(p.amount_paid for p in mo_pmts)), 2),
            count=len(mo_pmts),
        ))

    # ── 7. Status Distribution ────────────────────────────────────────────────
    total_count = len(obligations)
    total_amount = sum(float(o.amount) for o in obligations)
    status_groups = {
        StatusEnum.upcoming: [],
        StatusEnum.paid: [],
        StatusEnum.overdue: [],
    }
    for o in obligations:
        if o.status in status_groups:
            status_groups[o.status].append(o)

    status_distribution = [
        StatusDist(
            status=s.value,
            count=len(lst),
            total_amount=float(sum(o.amount for o in lst)),
            count_pct=round(len(lst) / total_count * 100, 2) if total_count else 0.0,
            amount_pct=round(float(sum(o.amount for o in lst)) / total_amount * 100, 2) if total_amount else 0.0,
        )
        for s, lst in status_groups.items()
    ]

    # ── 8. Top 5 Obligations by Amount ───────────────────────────────────────
    top5 = sorted(obligations, key=lambda o: -o.amount)[:5]
    top_obligations = [
        TopObligation(
            id=o.id,
            name=o.name,
            amount=float(o.amount),
            currency=o.currency,
            frequency=o.frequency.value,
            status=o.status.value,
            category_name=cat_map[o.category_id].name if o.category_id and o.category_id in cat_map else None,
            category_icon=cat_map[o.category_id].icon if o.category_id and o.category_id in cat_map else None,
        )
        for o in top5
    ]

    return AnalyticsOverview(
        category_spending=category_spending,
        monthly_liability_trend=monthly_trend,
        payment_history_stats=payment_history_stats,
        expense_summary=expense_summary,
        recurring_obligations=recurring_obligations,
        payment_trend=payment_trend,
        status_distribution=status_distribution,
        top_obligations=top_obligations,
    )
