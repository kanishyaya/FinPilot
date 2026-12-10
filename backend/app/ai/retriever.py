"""
Phase 6 — Financial Data Retriever

Fetches the authenticated user's financial records from the database
and structures them into context documents for the RAG pipeline.

SECURITY: Every query is scoped to `user_id` — cross-user data leakage
is architecturally impossible at this layer.
"""
from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy.orm import Session

from app.models.obligation import Obligation, StatusEnum
from app.models.payment_history import PaymentHistory
from app.models.category import Category


# ── helpers ──────────────────────────────────────────────────────────────────

def _fmt_money(amount: Decimal | float, currency: str = "INR") -> str:
    symbol = "₹" if currency.upper() == "INR" else currency
    return f"{symbol}{float(amount):,.2f}"


def _days_delta(d: date) -> int:
    """Positive = future, negative = past."""
    return (d - date.today()).days


# ── main retriever ───────────────────────────────────────────────────────────

class FinancialDataRetriever:
    """
    Builds natural-language context strings from the user's actual data.
    All methods accept `user_id` and only query rows belonging to that user.
    """

    def __init__(self, db: Session):
        self.db = db

    # ── internal query helpers ────────────────────────────────────────────────

    def _obligations(self, user_id: int) -> list[Obligation]:
        return (
            self.db.query(Obligation)
            .filter(Obligation.user_id == user_id)
            .order_by(Obligation.due_date)
            .all()
        )

    def _category_map(self, obligations: list[Obligation]) -> dict[int, Category]:
        cat_ids = {o.category_id for o in obligations if o.category_id}
        if not cat_ids:
            return {}
        cats = self.db.query(Category).filter(Category.id.in_(cat_ids)).all()
        return {c.id: c for c in cats}

    def _payment_history(self, user_id: int, limit: int = 50) -> list[PaymentHistory]:
        """Recent payment history across all user obligations."""
        return (
            self.db.query(PaymentHistory)
            .join(Obligation, PaymentHistory.obligation_id == Obligation.id)
            .filter(Obligation.user_id == user_id)
            .order_by(PaymentHistory.paid_on.desc())
            .limit(limit)
            .all()
        )

    # ── document builders ─────────────────────────────────────────────────────

    def get_upcoming_payments_doc(self, user_id: int, days_ahead: int = 30) -> str:
        """Upcoming payments within the next N days."""
        obligations = self._obligations(user_id)
        cat_map = self._category_map(obligations)
        cutoff = date.today() + timedelta(days=days_ahead)

        upcoming = [
            o for o in obligations
            if o.status == StatusEnum.upcoming and o.due_date <= cutoff
        ]

        if not upcoming:
            return f"No upcoming payments found in the next {days_ahead} days."

        lines = [f"Upcoming payments (next {days_ahead} days):"]
        for o in sorted(upcoming, key=lambda x: x.due_date):
            delta = _days_delta(o.due_date)
            when = "today" if delta == 0 else f"in {delta} day{'s' if delta != 1 else ''}"
            cat = cat_map.get(o.category_id)
            cat_label = f" [{cat.name}]" if cat else ""
            lines.append(
                f"- {o.name}{cat_label}: {_fmt_money(o.amount, o.currency)} "
                f"due {o.due_date.isoformat()} ({when}), frequency: {o.frequency.value}"
            )
        return "\n".join(lines)

    def get_overdue_payments_doc(self, user_id: int) -> str:
        """All overdue obligations."""
        obligations = self._obligations(user_id)
        cat_map = self._category_map(obligations)

        overdue = [o for o in obligations if o.status == StatusEnum.overdue]

        if not overdue:
            return "No overdue payments."

        lines = [f"Overdue payments ({len(overdue)} total):"]
        total = Decimal(0)
        for o in sorted(overdue, key=lambda x: x.due_date):
            delta = abs(_days_delta(o.due_date))
            cat = cat_map.get(o.category_id)
            cat_label = f" [{cat.name}]" if cat else ""
            lines.append(
                f"- {o.name}{cat_label}: {_fmt_money(o.amount, o.currency)} "
                f"(was due {o.due_date.isoformat()}, {delta} day{'s' if delta != 1 else ''} overdue)"
            )
            total += o.amount
        lines.append(f"Total overdue: {_fmt_money(total)}")
        return "\n".join(lines)

    def get_monthly_expenses_doc(self, user_id: int) -> str:
        """Monthly expense summary for the past 6 months."""
        obligations = self._obligations(user_id)
        today = date.today()

        # Build monthly buckets for last 6 months
        months: dict[str, dict[str, Any]] = {}
        for i in range(5, -1, -1):
            ref = date(today.year, today.month, 1) - timedelta(days=i * 30)
            key = f"{ref.year}-{ref.month:02d}"
            label = ref.strftime("%B %Y")
            months[key] = {"label": label, "total": Decimal(0), "paid": Decimal(0),
                           "upcoming": Decimal(0), "overdue": Decimal(0), "count": 0}

        for o in obligations:
            key = f"{o.due_date.year}-{o.due_date.month:02d}"
            if key in months:
                months[key]["total"] += o.amount
                months[key][o.status.value] += o.amount
                months[key]["count"] += 1

        lines = ["Monthly expense breakdown (last 6 months):"]
        for key in sorted(months.keys()):
            m = months[key]
            if m["count"] == 0:
                lines.append(f"- {m['label']}: No obligations recorded")
            else:
                lines.append(
                    f"- {m['label']}: Total {_fmt_money(m['total'])} "
                    f"({m['count']} obligations — "
                    f"paid: {_fmt_money(m['paid'])}, "
                    f"upcoming: {_fmt_money(m['upcoming'])}, "
                    f"overdue: {_fmt_money(m['overdue'])})"
                )
        return "\n".join(lines)

    def get_balance_summary_doc(self, user_id: int) -> str:
        """Summary of total obligations and what's outstanding vs paid."""
        obligations = self._obligations(user_id)

        total = sum(o.amount for o in obligations)
        paid = sum(o.amount for o in obligations if o.status == StatusEnum.paid)
        upcoming = sum(o.amount for o in obligations if o.status == StatusEnum.upcoming)
        overdue = sum(o.amount for o in obligations if o.status == StatusEnum.overdue)

        lines = [
            "Financial obligations summary:",
            f"- Total obligations tracked: {_fmt_money(total)} ({len(obligations)} items)",
            f"- Already paid: {_fmt_money(paid)} ({len([o for o in obligations if o.status == StatusEnum.paid])} items)",
            f"- Upcoming (to be paid): {_fmt_money(upcoming)} ({len([o for o in obligations if o.status == StatusEnum.upcoming])} items)",
            f"- Overdue (unpaid, past due): {_fmt_money(overdue)} ({len([o for o in obligations if o.status == StatusEnum.overdue])} items)",
            f"- Total outstanding (upcoming + overdue): {_fmt_money(upcoming + overdue)}",
        ]
        return "\n".join(lines)

    def get_payment_history_doc(self, user_id: int) -> str:
        """Recent payment history."""
        history = self._payment_history(user_id, limit=30)
        obligations = self._obligations(user_id)
        ob_map = {o.id: o for o in obligations}

        if not history:
            return "No payment history recorded yet."

        lines = [f"Recent payment history ({len(history)} records):"]
        for ph in history:
            ob = ob_map.get(ph.obligation_id)
            ob_name = ob.name if ob else f"Obligation #{ph.obligation_id}"
            method = f" via {ph.payment_method}" if ph.payment_method else ""
            ref = f" (ref: {ph.transaction_ref})" if ph.transaction_ref else ""
            note = f" — {ph.note}" if ph.note else ""
            lines.append(
                f"- {ph.paid_on.isoformat()}: Paid {_fmt_money(ph.amount_paid)} "
                f"for '{ob_name}'{method}{ref}{note}"
            )
        return "\n".join(lines)

    def get_spending_patterns_doc(self, user_id: int) -> str:
        """Category-level spending breakdown."""
        obligations = self._obligations(user_id)
        cat_map = self._category_map(obligations)

        cat_totals: dict[str, dict[str, Any]] = {}
        for o in obligations:
            cat = cat_map.get(o.category_id)
            cat_name = cat.name if cat else "Uncategorized"
            if cat_name not in cat_totals:
                cat_totals[cat_name] = {
                    "total": Decimal(0), "paid": Decimal(0),
                    "upcoming": Decimal(0), "overdue": Decimal(0), "count": 0,
                    "icon": (cat.icon if cat else "📦") or "📦",
                }
            cat_totals[cat_name]["total"] += o.amount
            cat_totals[cat_name][o.status.value] += o.amount
            cat_totals[cat_name]["count"] += 1

        if not cat_totals:
            return "No spending data available yet."

        sorted_cats = sorted(cat_totals.items(), key=lambda x: -float(x[1]["total"]))
        lines = ["Spending patterns by category:"]
        for name, data in sorted_cats:
            lines.append(
                f"- {data['icon']} {name}: {_fmt_money(data['total'])} total "
                f"({data['count']} obligation{'s' if data['count'] != 1 else ''}, "
                f"paid: {_fmt_money(data['paid'])}, "
                f"upcoming: {_fmt_money(data['upcoming'])}, "
                f"overdue: {_fmt_money(data['overdue'])})"
            )
        return "\n".join(lines)

    def get_all_context(self, user_id: int) -> str:
        """
        Assembles all financial context for the user into a single string.
        Used when the query is broad or ambiguous.
        """
        sections = [
            self.get_balance_summary_doc(user_id),
            self.get_upcoming_payments_doc(user_id),
            self.get_overdue_payments_doc(user_id),
            self.get_monthly_expenses_doc(user_id),
            self.get_spending_patterns_doc(user_id),
            self.get_payment_history_doc(user_id),
        ]
        return "\n\n".join(sections)

    def get_relevant_context(self, user_id: int, query: str) -> str:
        """
        Keyword-based context routing — retrieve only the sections most
        relevant to the user's query, keeping the prompt concise.
        """
        q = query.lower()

        # Keyword sets for each context type
        upcoming_kw = {"upcoming", "next", "due", "soon", "schedule", "coming", "when", "payment"}
        overdue_kw = {"overdue", "late", "missed", "past due", "unpaid", "behind"}
        monthly_kw = {"month", "monthly", "breakdown", "expenses", "spending this month", "last month"}
        balance_kw = {"balance", "total", "outstanding", "available", "how much", "owe", "afford"}
        history_kw = {"history", "paid", "payment history", "past payment", "previous", "record"}
        pattern_kw = {"category", "pattern", "trend", "breakdown", "where", "most", "analysis"}

        sections = []

        # Always include balance summary as baseline orientation
        sections.append(self.get_balance_summary_doc(user_id))

        if any(kw in q for kw in upcoming_kw):
            sections.append(self.get_upcoming_payments_doc(user_id))

        if any(kw in q for kw in overdue_kw):
            sections.append(self.get_overdue_payments_doc(user_id))

        if any(kw in q for kw in monthly_kw):
            sections.append(self.get_monthly_expenses_doc(user_id))

        if any(kw in q for kw in balance_kw):
            # already included above; add upcoming to clarify obligations
            sections.append(self.get_upcoming_payments_doc(user_id))

        if any(kw in q for kw in history_kw):
            sections.append(self.get_payment_history_doc(user_id))

        if any(kw in q for kw in pattern_kw):
            sections.append(self.get_spending_patterns_doc(user_id))

        # Deduplicate while preserving order
        seen: set[str] = set()
        unique: list[str] = []
        for s in sections:
            if s not in seen:
                seen.add(s)
                unique.append(s)

        # If nothing specific matched, fall back to full context
        if len(unique) <= 1:
            return self.get_all_context(user_id)

        return "\n\n".join(unique)
