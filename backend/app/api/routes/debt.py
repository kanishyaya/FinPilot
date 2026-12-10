"""
Phase 12 — AI Debt Optimization Module

Endpoints:
  GET    /api/debt                 — list all debt accounts
  POST   /api/debt                 — add a debt account
  PUT    /api/debt/{id}            — update a debt account
  DELETE /api/debt/{id}            — delete a debt account
  GET    /api/debt/analysis        — full optimization analysis (Snowball + Avalanche + Gemini AI)

Optimization logic:
  • Snowball  — pay minimums on all, throw extra at lowest balance first
  • Avalanche — pay minimums on all, throw extra at highest interest rate first
  • Computes month-by-month amortization for each strategy
  • Calculates total interest paid, payoff date, and savings vs minimum-only baseline
  • Calls Gemini 2.0 Flash for personalised debt-reduction suggestions
"""
from __future__ import annotations

import logging
import json
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.debt_account import DebtAccount, DebtTypeEnum
from app.models.obligation import Obligation, FrequencyEnum, StatusEnum
from app.models.payment_history import PaymentHistory, PaymentStatusEnum
from app.models.user import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/debt", tags=["Debt Optimization"])

# ── Pydantic schemas ──────────────────────────────────────────────────────────

class DebtAccountCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    debt_type: DebtTypeEnum = DebtTypeEnum.personal_loan
    outstanding_balance: float = Field(..., gt=0)
    original_principal: float = Field(..., gt=0)
    annual_interest_rate: float = Field(..., ge=0, le=100)
    minimum_monthly_payment: float = Field(..., ge=0)
    tenure_months: int | None = None
    start_date: date | None = None
    end_date: date | None = None
    currency: str = "INR"
    notes: str | None = None
    obligation_id: int | None = None


class DebtAccountUpdate(BaseModel):
    name: str | None = None
    debt_type: DebtTypeEnum | None = None
    outstanding_balance: float | None = None
    original_principal: float | None = None
    annual_interest_rate: float | None = None
    minimum_monthly_payment: float | None = None
    tenure_months: int | None = None
    start_date: date | None = None
    end_date: date | None = None
    notes: str | None = None
    is_active: bool | None = None
    obligation_id: int | None = None


class DebtAccountOut(BaseModel):
    id: int
    name: str
    debt_type: str
    outstanding_balance: float
    original_principal: float
    annual_interest_rate: float
    minimum_monthly_payment: float
    tenure_months: int | None
    start_date: date | None
    end_date: date | None
    currency: str
    is_active: bool
    notes: str | None
    obligation_id: int | None
    created_at: str

    model_config = {"from_attributes": True}


class PayoffMonth(BaseModel):
    month: int
    label: str               # "Month 1", "Jan 2027"
    total_balance: float
    total_interest_paid: float
    total_principal_paid: float


class DebtStrategyResult(BaseModel):
    name: str                # "Snowball" / "Avalanche" / "Minimum Only"
    description: str
    payoff_months: int
    payoff_date: str
    total_interest_paid: float
    total_paid: float
    monthly_payment: float
    interest_savings_vs_minimum: float
    months_saved_vs_minimum: int
    order: list[str]         # debt names in payoff order
    timeline: list[PayoffMonth]


class DebtSummary(BaseModel):
    total_outstanding: float
    total_original_principal: float
    total_minimum_payment: float
    weighted_avg_interest: float
    debt_count: int
    highest_rate_debt: str
    lowest_balance_debt: str
    total_interest_if_minimum_only: float


class DebtAnalysisResponse(BaseModel):
    summary: DebtSummary
    debts: list[DebtAccountOut]
    strategies: list[DebtStrategyResult]
    recommended_strategy: str
    extra_payment_suggestions: list[dict]   # [{extra: amount, impact: desc}]
    ai_insights: str
    ai_recommendations: list[str]
    computed_at: str


# ── Helpers ───────────────────────────────────────────────────────────────────

DEBT_TYPE_ICONS = {
    "home_loan":      "🏠",
    "car_loan":       "🚗",
    "personal_loan":  "💰",
    "credit_card":    "💳",
    "education_loan": "🎓",
    "business_loan":  "🏢",
    "emi":            "📱",
    "other":          "📄",
}


def _month_label(start: date, offset: int) -> str:
    """Return 'MMM YYYY' for start + offset months."""
    m = start.month + offset - 1
    y = start.year + m // 12
    m = m % 12 + 1
    return date(y, m, 1).strftime("%b %Y")


def _simulate_payoff(
    debts: list[dict],
    extra_monthly: float,
    priority_key: str,          # "balance" or "rate"
    max_months: int = 600,
) -> tuple[list[PayoffMonth], int, float, list[str]]:
    """
    Simulate month-by-month payoff using avalanche or snowball.

    debts: list of dicts with keys: name, balance, rate, min_payment
    extra_monthly: extra cash above minimums thrown at priority debt
    priority_key: "balance" (snowball) or "rate" (avalanche)
    Returns: (timeline, payoff_months, total_interest, payoff_order)
    """
    import copy
    debts_sim = copy.deepcopy(debts)
    # Sort by priority (ascending balance / descending rate)
    if priority_key == "balance":
        debts_sim.sort(key=lambda d: d["balance"])
    else:
        debts_sim.sort(key=lambda d: -d["rate"])

    timeline: list[PayoffMonth] = []
    total_interest = 0.0
    total_principal_paid = 0.0
    payoff_order: list[str] = []
    start = date.today().replace(day=1)

    for month in range(1, max_months + 1):
        if all(d["balance"] <= 0 for d in debts_sim):
            break

        month_interest = 0.0
        month_principal = 0.0

        # 1. Accrue interest & apply minimums
        freed_minimum = 0.0
        for d in debts_sim:
            if d["balance"] <= 0:
                continue
            monthly_rate = d["rate"] / 100 / 12
            interest = d["balance"] * monthly_rate
            d["balance"] += interest
            month_interest += interest

            pay = min(d["min_payment"], d["balance"])
            d["balance"] -= pay
            month_principal += pay
            if d["balance"] <= 0:
                freed_minimum += d["min_payment"]
                d["balance"] = 0
                if d["name"] not in payoff_order:
                    payoff_order.append(d["name"])

        # 2. Apply extra (+ freed minimums from paid-off debts) to priority debt
        extra_pool = extra_monthly + freed_minimum
        for d in debts_sim:
            if d["balance"] > 0:
                pay = min(extra_pool, d["balance"])
                d["balance"] -= pay
                month_principal += pay
                if d["balance"] <= 0:
                    d["balance"] = 0
                    if d["name"] not in payoff_order:
                        payoff_order.append(d["name"])
                break

        total_interest += month_interest
        total_principal_paid += month_principal

        timeline.append(PayoffMonth(
            month=month,
            label=_month_label(start, month),
            total_balance=round(sum(max(d["balance"], 0) for d in debts_sim), 2),
            total_interest_paid=round(total_interest, 2),
            total_principal_paid=round(total_principal_paid, 2),
        ))

    return timeline, len(timeline), round(total_interest, 2), payoff_order


def _build_strategy(
    name: str,
    description: str,
    debts_raw: list[dict],
    extra_monthly: float,
    priority_key: str,
    minimum_months: int,
    minimum_interest: float,
) -> DebtStrategyResult:
    timeline, months, interest, order = _simulate_payoff(debts_raw, extra_monthly, priority_key)
    total_min_pay = sum(d["min_payment"] for d in debts_raw)
    total_paid = sum(d["balance"] for d in debts_raw) + interest

    payoff_date = date.today() + timedelta(days=months * 30)

    return DebtStrategyResult(
        name=name,
        description=description,
        payoff_months=months,
        payoff_date=payoff_date.strftime("%b %Y"),
        total_interest_paid=round(interest, 2),
        total_paid=round(total_paid, 2),
        monthly_payment=round(total_min_pay + extra_monthly, 2),
        interest_savings_vs_minimum=round(maximum(minimum_interest - interest, 0), 2),
        months_saved_vs_minimum=max(minimum_months - months, 0),
        order=order,
        timeline=timeline[:60],   # cap to 5 years for response size
    )


def maximum(a, b):
    return a if a > b else b


# ── Gemini AI integration ─────────────────────────────────────────────────────

def _call_gemini(prompt: str) -> str:
    """Call Gemini 2.0 Flash via google-generativeai SDK."""
    try:
        import google.generativeai as genai
        genai.configure(api_key=settings.GEMINI_API_KEY)
        model = genai.GenerativeModel("gemini-2.0-flash")
        response = model.generate_content(prompt)
        return response.text.strip()
    except ImportError:
        logger.warning("google-generativeai not installed, falling back to rule-based")
        return ""
    except Exception as exc:
        logger.warning("Gemini call failed: %s", exc)
        return ""


def _gemini_debt_analysis(
    summary: DebtSummary,
    debts: list[DebtAccountOut],
    avalanche: DebtStrategyResult,
    snowball: DebtStrategyResult,
) -> tuple[str, list[str]]:
    """Generate AI debt insights and recommendations using Gemini 2.0 Flash."""

    if not getattr(settings, "GEMINI_API_KEY", ""):
        return _rule_based_insights(summary, avalanche, snowball)

    debt_lines = "\n".join([
        f"  • {d.name} ({d.debt_type}): ₹{d.outstanding_balance:,.0f} outstanding, "
        f"{d.annual_interest_rate:.1f}% p.a., min EMI ₹{d.minimum_monthly_payment:,.0f}"
        for d in debts
    ])

    prompt = f"""You are FinPilot AI, an expert Indian personal finance advisor specialising in debt reduction.

Analyse this user's debt portfolio and provide:
1. A concise, insightful paragraph (4-5 sentences) explaining their overall debt situation,
   the recommended strategy, and key financial risks. Be specific with numbers.
2. Exactly 5 actionable, personalised recommendations numbered 1-5.

Respond ONLY as valid JSON (no markdown, no backticks):
{{"insights": "paragraph here", "recommendations": ["rec1", "rec2", "rec3", "rec4", "rec5"]}}

USER DEBT PORTFOLIO:
{debt_lines}

SUMMARY:
- Total outstanding: ₹{summary.total_outstanding:,.0f}
- Weighted avg interest rate: {summary.weighted_avg_interest:.2f}% p.a.
- Total monthly minimums: ₹{summary.total_minimum_payment:,.0f}
- Highest-rate debt: {summary.highest_rate_debt}
- Lowest-balance debt: {summary.lowest_balance_debt}

STRATEGY COMPARISON:
- Avalanche (highest rate first):
    Payoff: {avalanche.payoff_months} months ({avalanche.payoff_date})
    Total interest: ₹{avalanche.total_interest_paid:,.0f}
    
- Snowball (lowest balance first):
    Payoff: {snowball.payoff_months} months ({snowball.payoff_date})
    Total interest: ₹{snowball.total_interest_paid:,.0f}
    Interest difference: ₹{abs(snowball.total_interest_paid - avalanche.total_interest_paid):,.0f}

Recommended strategy: {"Avalanche" if avalanche.total_interest_paid <= snowball.total_interest_paid else "Snowball"}

Provide specific, actionable, India-relevant advice. Use ₹ symbol. Keep each recommendation under 30 words."""

    raw = _call_gemini(prompt)
    if not raw:
        return _rule_based_insights(summary, avalanche, snowball)

    try:
        clean = raw.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
        data = json.loads(clean)
        insights = data.get("insights", "")
        recs = data.get("recommendations", [])
        if insights and isinstance(recs, list) and recs:
            return insights, [str(r) for r in recs[:5]]
    except Exception as exc:
        logger.warning("Gemini JSON parse failed: %s | raw: %s", exc, raw[:200])

    return _rule_based_insights(summary, avalanche, snowball)


def _rule_based_insights(
    summary: DebtSummary,
    avalanche: DebtStrategyResult,
    snowball: DebtStrategyResult,
) -> tuple[str, list[str]]:
    """Fallback rule-based insights when Gemini is unavailable."""
    better = avalanche if avalanche.total_interest_paid <= snowball.total_interest_paid else snowball
    worse  = snowball if better is avalanche else avalanche
    saving = worse.total_interest_paid - better.total_interest_paid

    insights = (
        f"You have ₹{summary.total_outstanding:,.0f} in outstanding debt across "
        f"{summary.debt_count} account(s) at a weighted average interest rate of "
        f"{summary.weighted_avg_interest:.1f}% p.a. "
        f"The {better.name} strategy saves ₹{saving:,.0f} in interest and clears all debt "
        f"by {better.payoff_date} — {better.months_saved_vs_minimum} months sooner than paying "
        f"only minimums. Your highest-cost debt is '{summary.highest_rate_debt}' — prioritising "
        f"this will have the biggest impact on total interest paid."
    )

    recs = [
        f"Switch to the {better.name} method immediately — saves ₹{saving:,.0f} in interest.",
        f"Target '{summary.highest_rate_debt}' aggressively; even ₹2,000 extra/month makes a significant difference.",
        "Build a 1-month emergency buffer before making extra debt payments to avoid rebound borrowing.",
        "Avoid new credit card debt — credit card interest (36%+ p.a.) destroys wealth faster than any investment gains.",
        "Review your budget for ₹3,000–5,000 in monthly savings (subscriptions, dining out) to redirect to debt.",
    ]
    return insights, recs


# ── CRUD routes ───────────────────────────────────────────────────────────────

@router.get("", response_model=list[DebtAccountOut])
def list_debt_accounts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all debt accounts for the authenticated user."""
    accounts = (
        db.query(DebtAccount)
        .filter(DebtAccount.user_id == current_user.id, DebtAccount.is_active == True)
        .order_by(DebtAccount.created_at.desc())
        .all()
    )
    return [_to_out(a) for a in accounts]


@router.post("", response_model=DebtAccountOut, status_code=status.HTTP_201_CREATED)
def create_debt_account(
    payload: DebtAccountCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add a new debt account."""
    # Validate linked obligation belongs to user
    if payload.obligation_id:
        ob = db.query(Obligation).filter(
            Obligation.id == payload.obligation_id,
            Obligation.user_id == current_user.id
        ).first()
        if not ob:
            raise HTTPException(404, "Obligation not found")

    account = DebtAccount(
        user_id=current_user.id,
        name=payload.name,
        debt_type=payload.debt_type,
        outstanding_balance=Decimal(str(payload.outstanding_balance)),
        original_principal=Decimal(str(payload.original_principal)),
        annual_interest_rate=Decimal(str(payload.annual_interest_rate)),
        minimum_monthly_payment=Decimal(str(payload.minimum_monthly_payment)),
        tenure_months=payload.tenure_months,
        start_date=payload.start_date,
        end_date=payload.end_date,
        currency=payload.currency,
        notes=payload.notes,
        obligation_id=payload.obligation_id,
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return _to_out(account)


@router.put("/{debt_id}", response_model=DebtAccountOut)
def update_debt_account(
    debt_id: int,
    payload: DebtAccountUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update a debt account."""
    account = _get_or_404(db, debt_id, current_user.id)
    for field, value in payload.model_dump(exclude_none=True).items():
        if field in ("outstanding_balance", "original_principal", "annual_interest_rate", "minimum_monthly_payment"):
            setattr(account, field, Decimal(str(value)))
        else:
            setattr(account, field, value)
    db.commit()
    db.refresh(account)
    return _to_out(account)


@router.delete("/{debt_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_debt_account(
    debt_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Soft-delete a debt account."""
    account = _get_or_404(db, debt_id, current_user.id)
    account.is_active = False
    db.commit()


# ── Analysis endpoint ─────────────────────────────────────────────────────────

@router.get("/analysis", response_model=DebtAnalysisResponse)
def get_debt_analysis(
    extra_monthly: float = 0.0,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Full debt optimization analysis.
    extra_monthly: additional amount above minimums available each month.
    """
    accounts = (
        db.query(DebtAccount)
        .filter(DebtAccount.user_id == current_user.id, DebtAccount.is_active == True)
        .all()
    )

    # Also pull in recurring obligations that look like debts (loans/EMIs from obligation table)
    # so users without explicit debt accounts still see something useful
    obligations = (
        db.query(Obligation)
        .filter(
            Obligation.user_id == current_user.id,
            Obligation.frequency == FrequencyEnum.monthly,
            Obligation.status == StatusEnum.upcoming,
        )
        .all()
    )

    if not accounts:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No debt accounts found. Please add your loans and credit cards to get started.",
        )

    # Build raw debt dicts for simulation
    debts_raw = [
        {
            "name": a.name,
            "balance": float(a.outstanding_balance),
            "rate": float(a.annual_interest_rate),
            "min_payment": float(a.minimum_monthly_payment),
        }
        for a in accounts
        if float(a.outstanding_balance) > 0
    ]

    if not debts_raw:
        raise HTTPException(400, "All debts have zero balance — nothing to optimise.")

    total_outstanding = sum(d["balance"] for d in debts_raw)
    total_min = sum(d["min_payment"] for d in debts_raw)
    weighted_rate = sum(d["balance"] * d["rate"] for d in debts_raw) / total_outstanding

    highest_rate = max(debts_raw, key=lambda d: d["rate"])["name"]
    lowest_bal   = min(debts_raw, key=lambda d: d["balance"])["name"]

    # ── Minimum-only baseline ─────────────────────────────────────────────────
    _, min_months, min_interest, _ = _simulate_payoff(debts_raw, 0, "rate")

    # ── Avalanche strategy ────────────────────────────────────────────────────
    tl_av, months_av, interest_av, order_av = _simulate_payoff(debts_raw, extra_monthly, "rate")
    payoff_date_av = date.today() + timedelta(days=months_av * 30)
    total_paid_av  = total_outstanding + interest_av
    avalanche = DebtStrategyResult(
        name="Avalanche",
        description="Pay minimums on all debts, then throw extra cash at the highest-interest debt first. Mathematically optimal — saves the most money.",
        payoff_months=months_av,
        payoff_date=payoff_date_av.strftime("%b %Y"),
        total_interest_paid=round(interest_av, 2),
        total_paid=round(total_paid_av, 2),
        monthly_payment=round(total_min + extra_monthly, 2),
        interest_savings_vs_minimum=round(max(min_interest - interest_av, 0), 2),
        months_saved_vs_minimum=max(min_months - months_av, 0),
        order=order_av,
        timeline=tl_av[:60],
    )

    # ── Snowball strategy ─────────────────────────────────────────────────────
    tl_sb, months_sb, interest_sb, order_sb = _simulate_payoff(debts_raw, extra_monthly, "balance")
    payoff_date_sb = date.today() + timedelta(days=months_sb * 30)
    total_paid_sb  = total_outstanding + interest_sb
    snowball = DebtStrategyResult(
        name="Snowball",
        description="Pay minimums on all debts, then attack the smallest balance first. Psychologically rewarding — quick wins keep you motivated.",
        payoff_months=months_sb,
        payoff_date=payoff_date_sb.strftime("%b %Y"),
        total_interest_paid=round(interest_sb, 2),
        total_paid=round(total_paid_sb, 2),
        monthly_payment=round(total_min + extra_monthly, 2),
        interest_savings_vs_minimum=round(max(min_interest - interest_sb, 0), 2),
        months_saved_vs_minimum=max(min_months - months_sb, 0),
        order=order_sb,
        timeline=tl_sb[:60],
    )

    # ── Minimum-only strategy (for comparison) ────────────────────────────────
    tl_mo, _, _, order_mo = _simulate_payoff(debts_raw, 0, "rate")
    payoff_date_mo = date.today() + timedelta(days=min_months * 30)
    minimum_only = DebtStrategyResult(
        name="Minimum Only",
        description="Pay only the minimum required each month. Slowest and most expensive — shown for comparison.",
        payoff_months=min_months,
        payoff_date=payoff_date_mo.strftime("%b %Y"),
        total_interest_paid=round(min_interest, 2),
        total_paid=round(total_outstanding + min_interest, 2),
        monthly_payment=round(total_min, 2),
        interest_savings_vs_minimum=0.0,
        months_saved_vs_minimum=0,
        order=order_mo,
        timeline=tl_mo[:60],
    )

    # ── Extra payment impact analysis ─────────────────────────────────────────
    extra_scenarios = []
    for extra in [1000, 2000, 5000, 10000]:
        _, em, ei, _ = _simulate_payoff(debts_raw, extra, "rate")
        saving = min_interest - ei
        months_saved = min_months - em
        extra_scenarios.append({
            "extra_amount": extra,
            "label": f"₹{extra:,}/month extra",
            "total_interest": round(ei, 2),
            "interest_saved": round(max(saving, 0), 2),
            "months_saved": max(months_saved, 0),
            "payoff_months": em,
        })

    # ── Recommended strategy ──────────────────────────────────────────────────
    recommended = "Avalanche" if interest_av <= interest_sb else "Snowball"

    # ── Summary ───────────────────────────────────────────────────────────────
    summary = DebtSummary(
        total_outstanding=round(total_outstanding, 2),
        total_original_principal=round(sum(float(a.original_principal) for a in accounts), 2),
        total_minimum_payment=round(total_min, 2),
        weighted_avg_interest=round(weighted_rate, 2),
        debt_count=len(accounts),
        highest_rate_debt=highest_rate,
        lowest_balance_debt=lowest_bal,
        total_interest_if_minimum_only=round(min_interest, 2),
    )

    debts_out = [_to_out(a) for a in accounts]

    # ── AI insights via Gemini ────────────────────────────────────────────────
    ai_insights, ai_recs = _gemini_debt_analysis(summary, debts_out, avalanche, snowball)

    return DebtAnalysisResponse(
        summary=summary,
        debts=debts_out,
        strategies=[avalanche, snowball, minimum_only],
        recommended_strategy=recommended,
        extra_payment_suggestions=extra_scenarios,
        ai_insights=ai_insights,
        ai_recommendations=ai_recs,
        computed_at=date.today().isoformat(),
    )


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_or_404(db: Session, debt_id: int, user_id: int) -> DebtAccount:
    a = db.query(DebtAccount).filter(
        DebtAccount.id == debt_id,
        DebtAccount.user_id == user_id,
    ).first()
    if not a:
        raise HTTPException(404, "Debt account not found")
    return a


def _to_out(a: DebtAccount) -> DebtAccountOut:
    return DebtAccountOut(
        id=a.id,
        name=a.name,
        debt_type=a.debt_type.value,
        outstanding_balance=float(a.outstanding_balance),
        original_principal=float(a.original_principal),
        annual_interest_rate=float(a.annual_interest_rate),
        minimum_monthly_payment=float(a.minimum_monthly_payment),
        tenure_months=a.tenure_months,
        start_date=a.start_date,
        end_date=a.end_date,
        currency=a.currency,
        is_active=a.is_active,
        notes=a.notes,
        obligation_id=a.obligation_id,
        created_at=a.created_at.isoformat(),
    )
