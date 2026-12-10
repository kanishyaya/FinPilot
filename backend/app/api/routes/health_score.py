"""
Phase 11 — AI Financial Health Score

GET /api/health-score

Computes a 0–100 financial health score from real user data:
  - Income proxy (monthly earnings from paid obligations pattern)
  - Expense ratio (recurring burden vs estimated income)
  - Debt-to-income ratio (overdue + upcoming liabilities vs paid)
  - Savings rate (paid on-time vs total obligations)
  - Upcoming liabilities pressure (next 30 days)
  - Payment history score (success rate + consistency)

Returns score, health category, contributing factors, and
AI-generated personalised improvement suggestions.
"""
from __future__ import annotations

import logging
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.obligation import FrequencyEnum, Obligation, StatusEnum
from app.models.payment_history import PaymentHistory, PaymentStatusEnum
from app.models.user import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/health-score", tags=["Health Score"])

# ── Monthly-equivalent multipliers ───────────────────────────────────────────
MONTHLY_EQUIV = {
    FrequencyEnum.weekly:    Decimal("52") / Decimal("12"),
    FrequencyEnum.monthly:   Decimal("1"),
    FrequencyEnum.quarterly: Decimal("1") / Decimal("3"),
    FrequencyEnum.yearly:    Decimal("1") / Decimal("12"),
    FrequencyEnum.one_time:  Decimal("0"),
}


def _mo(amount: Decimal, freq: FrequencyEnum) -> float:
    return float(amount * MONTHLY_EQUIV.get(freq, Decimal("0")))


# ── Pydantic models ───────────────────────────────────────────────────────────

class ScoreFactor(BaseModel):
    name: str
    score: float          # 0–100 for this factor
    weight: float         # contribution weight
    status: str           # "good" | "warning" | "critical"
    detail: str


class HealthScoreResponse(BaseModel):
    overall_score: float          # 0–100
    category: str                 # Excellent / Good / Fair / At Risk / Critical
    category_color: str           # CSS color token
    factors: list[ScoreFactor]
    suggestions: list[str]        # AI-generated
    computed_at: str              # ISO date
    # Raw metrics exposed for transparency
    metrics: dict


# ── Scoring helpers ───────────────────────────────────────────────────────────

def _factor_status(score: float) -> str:
    if score >= 75:
        return "good"
    if score >= 45:
        return "warning"
    return "critical"


def _category(score: float) -> tuple[str, str]:
    if score >= 85:
        return "Excellent", "#10b981"
    if score >= 70:
        return "Good", "#22d3ee"
    if score >= 50:
        return "Fair", "#f59e0b"
    if score >= 30:
        return "At Risk", "#f97316"
    return "Critical", "#ef4444"


# ── AI suggestion generator ───────────────────────────────────────────────────

def _generate_suggestions(metrics: dict) -> list[str]:
    """Call the OpenAI API (same key as chat) to generate personalised tips."""
    if not getattr(settings, "OPENAI_API_KEY", ""):
        return _rule_based_suggestions(metrics)

    try:
        from langchain_openai import ChatOpenAI
        from langchain_core.messages import HumanMessage, SystemMessage
        from langchain_core.output_parsers import StrOutputParser

        llm = ChatOpenAI(
            model="gpt-4o-mini",
            temperature=0.4,
            openai_api_key=settings.OPENAI_API_KEY,
            max_tokens=600,
        )

        system = (
            "You are FinPilot AI, a concise personal finance coach. "
            "Given a user's financial health metrics, provide exactly 4 short, "
            "actionable, specific improvement suggestions in plain English. "
            "Format as a JSON array of strings, no markdown, no preamble. "
            "Focus on the weakest areas. Each suggestion under 25 words. "
            "Use ₹ for currency references."
        )

        user_msg = (
            f"Financial metrics:\n"
            f"- Overall health score: {metrics['overall_score']:.0f}/100\n"
            f"- Payment success rate: {metrics['payment_success_rate']:.1f}%\n"
            f"- Overdue obligations: {metrics['overdue_count']} (₹{metrics['overdue_amount']:,.0f})\n"
            f"- Upcoming 30-day liabilities: ₹{metrics['upcoming_30d_amount']:,.0f}\n"
            f"- Recurring monthly burden: ₹{metrics['recurring_monthly_burden']:,.0f}\n"
            f"- Savings score (on-time ratio): {metrics['savings_score']:.0f}/100\n"
            f"- Debt pressure score: {metrics['debt_score']:.0f}/100\n"
            f"- Payment history score: {metrics['payment_history_score']:.0f}/100\n"
            f"Provide 4 specific, actionable improvements."
        )

        chain = llm | StrOutputParser()
        raw = chain.invoke([SystemMessage(content=system), HumanMessage(content=user_msg)])

        import json
        # Strip markdown fences if present
        clean = raw.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
        suggestions = json.loads(clean)
        if isinstance(suggestions, list):
            return [str(s) for s in suggestions[:5]]

    except Exception as exc:
        logger.warning("AI suggestion generation failed: %s", exc)

    return _rule_based_suggestions(metrics)


def _rule_based_suggestions(metrics: dict) -> list[str]:
    """Fallback rule-based suggestions when AI is unavailable."""
    tips = []

    if metrics.get("payment_success_rate", 100) < 80:
        tips.append("Set up auto-pay or calendar reminders to reduce failed payments and protect your credit.")

    if metrics.get("overdue_count", 0) > 0:
        tips.append(
            f"Clear {metrics['overdue_count']} overdue obligation(s) immediately to stop penalty accumulation."
        )

    if metrics.get("debt_score", 100) < 50:
        tips.append("Your liability-to-payment ratio is high. Consider a debt repayment plan or EMI consolidation.")

    if metrics.get("upcoming_30d_amount", 0) > metrics.get("recurring_monthly_burden", 1) * 1.5:
        tips.append("Large payments are due soon. Build a 30-day cash buffer to avoid shortfalls.")

    if metrics.get("savings_score", 100) < 60:
        tips.append("Automate a fixed savings transfer each month before paying other bills.")

    if not tips:
        tips.append("Great work! Maintain your payment streak and consider investing surplus funds.")
        tips.append("Review your recurring subscriptions quarterly to eliminate unused services.")

    return tips[:4]


# ── Main route ────────────────────────────────────────────────────────────────

@router.get("", response_model=HealthScoreResponse)
def get_health_score(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compute and return the authenticated user's financial health score."""

    obligations: list[Obligation] = (
        db.query(Obligation)
        .filter(Obligation.user_id == current_user.id)
        .all()
    )

    ob_ids = [o.id for o in obligations]
    payments: list[PaymentHistory] = []
    if ob_ids:
        payments = (
            db.query(PaymentHistory)
            .filter(PaymentHistory.obligation_id.in_(ob_ids))
            .all()
        )

    today = date.today()
    cutoff_30d = today + timedelta(days=30)

    # ── Raw metric calculations ───────────────────────────────────────────────

    upcoming = [o for o in obligations if o.status == StatusEnum.upcoming]
    paid_obs  = [o for o in obligations if o.status == StatusEnum.paid]
    overdue   = [o for o in obligations if o.status == StatusEnum.overdue]

    overdue_amount   = float(sum(o.amount for o in overdue))
    upcoming_30d     = [o for o in upcoming if o.due_date <= cutoff_30d]
    upcoming_30d_amt = float(sum(o.amount for o in upcoming_30d))

    recurring = [o for o in obligations if o.frequency != FrequencyEnum.one_time]
    recurring_monthly = sum(_mo(o.amount, o.frequency) for o in recurring)

    # Payment history stats
    successful_pmts = [p for p in payments if p.payment_status == PaymentStatusEnum.success]
    failed_pmts     = [p for p in payments if p.payment_status == PaymentStatusEnum.failed]
    total_pmts = len(payments)
    success_rate = (len(successful_pmts) / total_pmts * 100) if total_pmts else 100.0

    total_paid_amt = float(sum(p.amount_paid for p in successful_pmts))

    # ── Factor 1: Payment History Score (weight 25%) ──────────────────────────
    # Based on success rate + consistency (streak of recent payments)
    recent_12 = sorted(successful_pmts, key=lambda p: p.paid_on or today, reverse=True)[:12]
    consistency_bonus = min(len(recent_12) / 12 * 20, 20)  # up to +20 for consistency
    ph_score = min((success_rate * 0.8) + consistency_bonus, 100)

    # ── Factor 2: Debt Pressure Score (weight 25%) ────────────────────────────
    # Overdue / (paid total). Lower overdue = better score
    total_obligation_amt = float(sum(o.amount for o in obligations)) or 1
    debt_ratio = overdue_amount / (total_paid_amt + 1)  # avoid div/0
    # Score: 100 when no overdue, 0 when overdue > 2x paid
    debt_score = max(0.0, min(100.0, 100 - (debt_ratio * 50)))

    # ── Factor 3: Savings / On-Time Ratio (weight 20%) ───────────────────────
    # Paid obligations vs total; more paid = better
    total_obs = len(obligations) or 1
    savings_score = (len(paid_obs) / total_obs) * 100

    # ── Factor 4: Upcoming Liability Pressure (weight 15%) ───────────────────
    # How heavy are the next 30 days vs paid average monthly
    avg_monthly_paid = total_paid_amt / max(1, len(set(
        (p.paid_on.year, p.paid_on.month)
        for p in successful_pmts if p.paid_on
    )))
    pressure_ratio = upcoming_30d_amt / (avg_monthly_paid + 1)
    liability_score = max(0.0, min(100.0, 100 - (pressure_ratio - 1) * 30))

    # ── Factor 5: Expense Efficiency (weight 15%) ─────────────────────────────
    # How well-distributed obligations are (overdue spikes = bad)
    overdue_pct = (len(overdue) / total_obs) * 100
    expense_score = max(0.0, 100 - overdue_pct * 2)

    # ── Weighted Overall ──────────────────────────────────────────────────────
    WEIGHTS = {
        "payment_history":  0.25,
        "debt_pressure":    0.25,
        "savings_ratio":    0.20,
        "liability_pressure": 0.15,
        "expense_efficiency": 0.15,
    }

    overall = (
        ph_score     * WEIGHTS["payment_history"]  +
        debt_score   * WEIGHTS["debt_pressure"]    +
        savings_score* WEIGHTS["savings_ratio"]    +
        liability_score * WEIGHTS["liability_pressure"] +
        expense_score * WEIGHTS["expense_efficiency"]
    )
    overall = round(min(100.0, max(0.0, overall)), 1)

    cat_name, cat_color = _category(overall)

    # ── Build factors list ────────────────────────────────────────────────────
    factors = [
        ScoreFactor(
            name="Payment History",
            score=round(ph_score, 1),
            weight=WEIGHTS["payment_history"],
            status=_factor_status(ph_score),
            detail=f"{len(successful_pmts)} successful payments, {success_rate:.0f}% success rate",
        ),
        ScoreFactor(
            name="Debt Management",
            score=round(debt_score, 1),
            weight=WEIGHTS["debt_pressure"],
            status=_factor_status(debt_score),
            detail=f"{len(overdue)} overdue obligations totalling ₹{overdue_amount:,.0f}",
        ),
        ScoreFactor(
            name="Savings & On-Time Ratio",
            score=round(savings_score, 1),
            weight=WEIGHTS["savings_ratio"],
            status=_factor_status(savings_score),
            detail=f"{len(paid_obs)}/{total_obs} obligations cleared on time",
        ),
        ScoreFactor(
            name="Upcoming Liability Pressure",
            score=round(liability_score, 1),
            weight=WEIGHTS["liability_pressure"],
            status=_factor_status(liability_score),
            detail=f"₹{upcoming_30d_amt:,.0f} due in next 30 days",
        ),
        ScoreFactor(
            name="Expense Efficiency",
            score=round(expense_score, 1),
            weight=WEIGHTS["expense_efficiency"],
            status=_factor_status(expense_score),
            detail=f"{overdue_pct:.0f}% of obligations are overdue",
        ),
    ]

    # ── Metrics dict for AI ───────────────────────────────────────────────────
    metrics = {
        "overall_score": overall,
        "payment_success_rate": success_rate,
        "overdue_count": len(overdue),
        "overdue_amount": overdue_amount,
        "upcoming_30d_amount": upcoming_30d_amt,
        "recurring_monthly_burden": recurring_monthly,
        "savings_score": savings_score,
        "debt_score": debt_score,
        "payment_history_score": ph_score,
        "liability_score": liability_score,
        "expense_score": expense_score,
        "total_obligations": len(obligations),
        "total_paid": total_paid_amt,
    }

    suggestions = _generate_suggestions(metrics)

    return HealthScoreResponse(
        overall_score=overall,
        category=cat_name,
        category_color=cat_color,
        factors=factors,
        suggestions=suggestions,
        computed_at=today.isoformat(),
        metrics=metrics,
    )
