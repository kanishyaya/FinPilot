"""
Phase 7 — Financial Insights Analyzer

Derives data-driven insights from the user's actual obligation and payment
history records. All insights cite concrete figures from the database.

Insight types generated:
  - Spending trend (month-over-month change)
  - Increasing recurring expenses (obligations whose amount grew)
  - Upcoming high-value payments (next 30 days, above threshold)
  - Overdue risk (total overdue exposure)
  - Category concentration (single category dominance)
  - Payment reliability (on-time vs late payment ratio)
  - Largest upcoming month
  - Cash crunch weeks (weeks with unusually high outflow)
"""
from __future__ import annotations

from calendar import monthrange
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from app.models.obligation import Obligation, StatusEnum
from app.models.payment_history import PaymentHistory
from app.models.category import Category
from app.forecasting.engine import ForecastEngine, _add_months


# ── severity levels ───────────────────────────────────────────────────────────
SEVERITY_INFO    = "info"
SEVERITY_WARNING = "warning"
SEVERITY_ALERT   = "alert"


def _fmt(amount: float, currency: str = "INR") -> str:
    sym = "₹" if currency.upper() == "INR" else currency
    return f"{sym}{amount:,.0f}"


# ── insight builders ──────────────────────────────────────────────────────────

def _spending_trend(obligations: list[Obligation]) -> dict | None:
    """Compare this month's total obligations vs last month's."""
    today = date.today()
    this_m = (today.year, today.month)
    last_m_date = _add_months(date(today.year, today.month, 1), -1)
    last_m = (last_m_date.year, last_m_date.month)

    def month_total(ym):
        return sum(
            float(o.amount) for o in obligations
            if (o.due_date.year, o.due_date.month) == ym
        )

    this_total = month_total(this_m)
    last_total = month_total(last_m)

    if last_total == 0:
        return None

    pct_change = ((this_total - last_total) / last_total) * 100

    if abs(pct_change) < 2:
        return None  # not worth surfacing tiny changes

    direction = "up" if pct_change > 0 else "down"
    severity = SEVERITY_WARNING if pct_change > 20 else SEVERITY_INFO
    return {
        "type": "spending_trend",
        "severity": severity,
        "title": f"Spending {direction} {abs(pct_change):.0f}% vs last month",
        "detail": (
            f"This month's obligations total {_fmt(this_total)}, "
            f"{'higher' if pct_change > 0 else 'lower'} than last month's {_fmt(last_total)}."
        ),
        "icon": "📈" if pct_change > 0 else "📉",
        "value": round(pct_change, 1),
    }


def _overdue_risk(obligations: list[Obligation]) -> dict | None:
    """Surface total overdue exposure."""
    overdue = [o for o in obligations if o.status == StatusEnum.overdue]
    if not overdue:
        return None
    total = sum(float(o.amount) for o in overdue)
    oldest = min(o.due_date for o in overdue)
    days_old = (date.today() - oldest).days
    return {
        "type": "overdue_risk",
        "severity": SEVERITY_ALERT,
        "title": f"{len(overdue)} overdue payment{'s' if len(overdue) > 1 else ''} totalling {_fmt(total)}",
        "detail": (
            f"Your oldest overdue obligation is {days_old} day{'s' if days_old != 1 else ''} past due. "
            "Late payments may attract penalties — consider clearing these first."
        ),
        "icon": "🚨",
        "value": total,
    }


def _high_value_upcoming(obligations: list[Obligation]) -> dict | None:
    """Flag any single payment > ₹10,000 due in the next 14 days."""
    today = date.today()
    cutoff = today + timedelta(days=14)
    HIGH_THRESHOLD = 10_000

    upcoming_large = [
        o for o in obligations
        if o.status == StatusEnum.upcoming
        and o.due_date <= cutoff
        and float(o.amount) >= HIGH_THRESHOLD
    ]
    if not upcoming_large:
        return None

    biggest = max(upcoming_large, key=lambda o: o.amount)
    days_to = (biggest.due_date - today).days
    when = "today" if days_to == 0 else f"in {days_to} day{'s' if days_to != 1 else ''}"
    return {
        "type": "high_value_upcoming",
        "severity": SEVERITY_WARNING,
        "title": f"High-value payment due {when}: {_fmt(float(biggest.amount))}",
        "detail": (
            f"'{biggest.name}' of {_fmt(float(biggest.amount))} is due on "
            f"{biggest.due_date.isoformat()}. Ensure funds are available."
        ),
        "icon": "💰",
        "value": float(biggest.amount),
    }


def _category_concentration(
    obligations: list[Obligation],
    category_map: dict[int, Category],
) -> dict | None:
    """Warn if one category dominates (>50%) of total spending."""
    total = sum(float(o.amount) for o in obligations)
    if total == 0:
        return None

    cat_totals: dict[str, float] = defaultdict(float)
    for o in obligations:
        cat = category_map.get(o.category_id)
        name = cat.name if cat else "Uncategorized"
        cat_totals[name] += float(o.amount)

    top_name, top_val = max(cat_totals.items(), key=lambda x: x[1])
    pct = (top_val / total) * 100

    if pct < 50:
        return None

    return {
        "type": "category_concentration",
        "severity": SEVERITY_INFO,
        "title": f"'{top_name}' accounts for {pct:.0f}% of obligations",
        "detail": (
            f"Your '{top_name}' category totals {_fmt(top_val)}, "
            f"which is {pct:.0f}% of all tracked obligations ({_fmt(total)}). "
            "Consider reviewing this category for savings opportunities."
        ),
        "icon": "📊",
        "value": round(pct, 1),
    }


def _payment_reliability(payment_history: list[PaymentHistory], obligations: list[Obligation]) -> dict | None:
    """Calculate on-time vs late payment ratio from historical records."""
    if len(payment_history) < 3:
        return None  # too little data

    ob_map = {o.id: o for o in obligations}
    on_time = 0
    late = 0

    for ph in payment_history:
        ob = ob_map.get(ph.obligation_id)
        if not ob:
            continue
        if ph.paid_on <= ob.due_date:
            on_time += 1
        else:
            late += 1

    total = on_time + late
    if total == 0:
        return None

    on_time_pct = (on_time / total) * 100
    if on_time_pct >= 95:
        return {
            "type": "payment_reliability",
            "severity": SEVERITY_INFO,
            "title": f"Excellent payment record: {on_time_pct:.0f}% on time",
            "detail": f"You've made {on_time} of {total} payments on or before the due date. Keep it up!",
            "icon": "✅",
            "value": round(on_time_pct, 1),
        }
    if on_time_pct < 70:
        return {
            "type": "payment_reliability",
            "severity": SEVERITY_WARNING,
            "title": f"Payment timeliness needs attention: {on_time_pct:.0f}% on time",
            "detail": (
                f"{late} of your last {total} recorded payments were made after the due date. "
                "Consider setting up reminders to avoid penalties."
            ),
            "icon": "⚠️",
            "value": round(on_time_pct, 1),
        }
    return None


def _cash_crunch_week(
    obligations: list[Obligation],
    category_map: dict[int, Category],
) -> dict | None:
    """Find the single busiest upcoming week by outflow."""
    engine = ForecastEngine(obligations, category_map)
    weekly = engine.weekly_forecast(weeks=8)

    totals = [(w["total"], w["week_label"]) for w in weekly if w["total"] > 0]
    if not totals:
        return None

    peak_total, peak_label = max(totals, key=lambda x: x[0])
    avg = sum(t for t, _ in totals) / len(totals) if totals else 0

    if avg == 0 or peak_total < avg * 1.5:
        return None  # no notable spike

    return {
        "type": "cash_crunch_week",
        "severity": SEVERITY_WARNING,
        "title": f"Heavy outflow week: {peak_label}",
        "detail": (
            f"{peak_label} has projected outflows of {_fmt(peak_total)}, "
            f"which is {((peak_total/avg - 1)*100):.0f}% above your average weekly outflow of {_fmt(avg)}. "
            "Plan ahead to ensure liquidity."
        ),
        "icon": "📅",
        "value": round(peak_total, 2),
    }


def _largest_upcoming_month(
    obligations: list[Obligation],
    category_map: dict[int, Category],
) -> dict | None:
    """Surface which of the next 6 months has the highest forecasted outflow."""
    engine = ForecastEngine(obligations, category_map)
    monthly = engine.monthly_forecast(months=6)

    non_zero = [m for m in monthly if m["total"] > 0]
    if len(non_zero) < 2:
        return None

    peak = max(non_zero, key=lambda m: m["total"])
    today = date.today()
    this_month_label = date(today.year, today.month, 1).strftime("%b %Y")

    if peak["month_label"] == this_month_label:
        return None  # current month peak is not a forward-looking insight

    return {
        "type": "largest_upcoming_month",
        "severity": SEVERITY_INFO,
        "title": f"{peak['month_label']} is your heaviest upcoming month",
        "detail": (
            f"Forecasted outflows for {peak['month_label']} are {_fmt(peak['total'])} "
            f"across {peak['entry_count']} obligation{'s' if peak['entry_count'] != 1 else ''}. "
            "Consider planning your cash flow accordingly."
        ),
        "icon": "🗓️",
        "value": peak["total"],
    }


# ── public function ───────────────────────────────────────────────────────────

def generate_insights(
    obligations: list[Obligation],
    payment_history: list[PaymentHistory],
    category_map: dict[int, Category],
) -> list[dict]:
    """
    Run all insight analyzers and return a deduplicated, severity-sorted list.
    Returns at most 6 insights to avoid overwhelming the UI.
    """
    generators = [
        lambda: _overdue_risk(obligations),
        lambda: _high_value_upcoming(obligations),
        lambda: _cash_crunch_week(obligations, category_map),
        lambda: _spending_trend(obligations),
        lambda: _largest_upcoming_month(obligations, category_map),
        lambda: _payment_reliability(payment_history, obligations),
        lambda: _category_concentration(obligations, category_map),
    ]

    severity_order = {SEVERITY_ALERT: 0, SEVERITY_WARNING: 1, SEVERITY_INFO: 2}
    results = []
    for gen in generators:
        try:
            insight = gen()
            if insight:
                results.append(insight)
        except Exception:
            pass  # silently skip any insight that errors (data edge case)

    # Sort by severity, then deduplicate by type
    seen_types: set[str] = set()
    unique = []
    for ins in sorted(results, key=lambda x: severity_order.get(x["severity"], 99)):
        if ins["type"] not in seen_types:
            seen_types.add(ins["type"])
            unique.append(ins)

    return unique[:6]
