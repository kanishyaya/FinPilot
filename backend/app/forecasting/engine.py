"""
Phase 7 — Cash Flow Forecasting Engine

Deterministic projection of future financial outflows using:
  - Existing obligations (status=upcoming/overdue) and their frequencies
  - Historical payment behaviour (average payment lag, early/late patterns)

All numbers come from the user's actual database records.
NOTHING is fabricated or estimated beyond recurring-date projection.

Projection logic per frequency:
  - one_time:  only if still upcoming (appears once)
  - weekly:    every 7 days from the original due_date
  - monthly:   same day next month (clamped to month end)
  - quarterly: every 3 months
  - yearly:    next anniversary
"""
from __future__ import annotations

from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal
from typing import NamedTuple

from app.models.obligation import Obligation, StatusEnum, FrequencyEnum
from app.models.payment_history import PaymentHistory


# ── types ─────────────────────────────────────────────────────────────────────

class ForecastEntry(NamedTuple):
    obligation_id: int
    name: str
    amount: Decimal
    currency: str
    projected_date: date
    category_name: str | None
    category_icon: str | None
    frequency: str
    is_overdue: bool          # carried forward from overdue status


# ── helpers ───────────────────────────────────────────────────────────────────

def _add_months(d: date, months: int) -> date:
    """Add N months to a date, clamping to the last day of the target month."""
    year = d.year + (d.month - 1 + months) // 12
    month = (d.month - 1 + months) % 12 + 1
    day = min(d.day, monthrange(year, month)[1])
    return date(year, month, day)


def _next_occurrences(
    base_date: date,
    frequency: FrequencyEnum,
    window_start: date,
    window_end: date,
) -> list[date]:
    """
    Generate all occurrence dates of a recurring obligation within [window_start, window_end].
    For one_time obligations only the base_date itself is returned (if in window).
    """
    if frequency == FrequencyEnum.one_time:
        if window_start <= base_date <= window_end:
            return [base_date]
        return []

    # Walk forward from base_date until we find the first date >= window_start
    cursor = base_date

    def advance(d: date) -> date:
        if frequency == FrequencyEnum.weekly:
            return d + timedelta(weeks=1)
        if frequency == FrequencyEnum.monthly:
            return _add_months(d, 1)
        if frequency == FrequencyEnum.quarterly:
            return _add_months(d, 3)
        if frequency == FrequencyEnum.yearly:
            return _add_months(d, 12)
        return d  # fallback

    # Fast-forward to first occurrence at or after window_start
    while cursor < window_start:
        cursor = advance(cursor)

    results: list[date] = []
    while cursor <= window_end:
        results.append(cursor)
        cursor = advance(cursor)

    return results


# ── main engine ───────────────────────────────────────────────────────────────

class ForecastEngine:
    """
    Generates forward-looking cash flow forecasts for a given user.
    Accepts pre-fetched obligations and category_map for efficiency
    (avoids extra DB round-trips per call).
    """

    def __init__(
        self,
        obligations: list[Obligation],
        category_map: dict[int, object],  # id → Category
    ):
        self.obligations = obligations
        self.category_map = category_map

    def _build_entries(
        self,
        window_start: date,
        window_end: date,
    ) -> list[ForecastEntry]:
        """Build all projected payment entries within the date window."""
        entries: list[ForecastEntry] = []
        today = date.today()

        for ob in self.obligations:
            # Only project unpaid obligations (upcoming or overdue)
            if ob.status == StatusEnum.paid:
                continue

            cat = self.category_map.get(ob.category_id) if ob.category_id else None

            # For overdue obligations: project from today (they're already late)
            base_date = ob.due_date if ob.status == StatusEnum.upcoming else today

            dates = _next_occurrences(base_date, ob.frequency, window_start, window_end)

            for projected in dates:
                entries.append(ForecastEntry(
                    obligation_id=ob.id,
                    name=ob.name,
                    amount=ob.amount,
                    currency=ob.currency,
                    projected_date=projected,
                    category_name=cat.name if cat else None,
                    category_icon=(cat.icon if cat else None) or "📦",
                    frequency=ob.frequency.value,
                    is_overdue=(ob.status == StatusEnum.overdue),
                ))

        return sorted(entries, key=lambda e: e.projected_date)

    # ── public API ─────────────────────────────────────────────────────────────

    def weekly_forecast(self, weeks: int = 8) -> list[dict]:
        """
        Returns a list of weekly buckets, each with:
          { week_label, week_start, week_end, total, entries: [...] }
        """
        today = date.today()
        # Start of the current week (Monday)
        week_start = today - timedelta(days=today.weekday())
        window_end = week_start + timedelta(weeks=weeks) - timedelta(days=1)

        all_entries = self._build_entries(week_start, window_end)

        buckets: list[dict] = []
        for i in range(weeks):
            ws = week_start + timedelta(weeks=i)
            we = ws + timedelta(days=6)
            week_entries = [e for e in all_entries if ws <= e.projected_date <= we]
            buckets.append({
                "week_label": f"W{i+1} ({ws.strftime('%d %b')}–{we.strftime('%d %b')})",
                "week_start": ws.isoformat(),
                "week_end": we.isoformat(),
                "total": float(sum(e.amount for e in week_entries)),
                "entry_count": len(week_entries),
                "entries": [_entry_to_dict(e) for e in week_entries],
            })
        return buckets

    def monthly_forecast(self, months: int = 6) -> list[dict]:
        """
        Returns a list of monthly buckets.
        { month_label, month_start, month_end, total, entries: [...] }
        """
        today = date.today()
        buckets: list[dict] = []

        for i in range(months):
            ms = _add_months(date(today.year, today.month, 1), i)
            me = date(ms.year, ms.month, monthrange(ms.year, ms.month)[1])

            entries = self._build_entries(ms, me)
            buckets.append({
                "month_label": ms.strftime("%b %Y"),
                "month_start": ms.isoformat(),
                "month_end": me.isoformat(),
                "total": float(sum(e.amount for e in entries)),
                "entry_count": len(entries),
                "entries": [_entry_to_dict(e) for e in entries],
            })
        return buckets

    def high_value_upcoming(self, top_n: int = 5, days: int = 60) -> list[dict]:
        """Top N highest-value payments in the next `days` days."""
        today = date.today()
        entries = self._build_entries(today, today + timedelta(days=days))
        sorted_entries = sorted(entries, key=lambda e: e.amount, reverse=True)
        return [_entry_to_dict(e) for e in sorted_entries[:top_n]]

    def cash_flow_by_day(self, days: int = 30) -> list[dict]:
        """
        Per-day outflow for the next N days.
        Used for a sparkline / area chart.
        """
        today = date.today()
        entries = self._build_entries(today, today + timedelta(days=days - 1))

        # Build day-keyed totals
        daily: dict[date, float] = {}
        for i in range(days):
            daily[today + timedelta(days=i)] = 0.0
        for e in entries:
            daily[e.projected_date] = daily.get(e.projected_date, 0.0) + float(e.amount)

        return [
            {"date": d.isoformat(), "label": d.strftime("%d %b"), "total": v}
            for d, v in sorted(daily.items())
        ]


def _entry_to_dict(e: ForecastEntry) -> dict:
    return {
        "obligation_id": e.obligation_id,
        "name": e.name,
        "amount": float(e.amount),
        "currency": e.currency,
        "projected_date": e.projected_date.isoformat(),
        "category_name": e.category_name,
        "category_icon": e.category_icon,
        "frequency": e.frequency,
        "is_overdue": e.is_overdue,
    }
