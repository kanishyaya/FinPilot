"""
Phase 11 — What-If Financial Simulator

POST /api/simulator/run

Accepts a scenario definition, computes projected financial impact
using the user's real data, then calls the AI to explain the results
and recommend actions.

Supported scenario types:
  - salary_change       : monthly income change (increase/decrease)
  - new_loan            : adds a new EMI obligation
  - major_purchase      : one-time expense impact
  - emi_prepayment      : paying off an existing obligation early
  - investment          : redirecting funds to investment (opportunity cost)
  - expense_reduction   : reducing a recurring expense category
"""
from __future__ import annotations

import logging
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.obligation import FrequencyEnum, Obligation, StatusEnum
from app.models.payment_history import PaymentHistory, PaymentStatusEnum
from app.models.user import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/simulator", tags=["Financial Simulator"])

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


# ── Request / Response models ─────────────────────────────────────────────────

class ScenarioParams(BaseModel):
    # salary_change
    new_monthly_income: float | None = Field(None, description="New monthly take-home salary in INR")

    # new_loan
    loan_amount: float | None = None
    loan_tenure_months: int | None = None
    loan_interest_rate: float | None = None      # annual %

    # major_purchase
    purchase_amount: float | None = None
    purchase_name: str | None = None

    # emi_prepayment
    obligation_id: int | None = None             # existing obligation to prepay
    prepayment_amount: float | None = None

    # investment
    monthly_investment: float | None = None
    investment_return_rate: float | None = None  # annual % expected return
    investment_horizon_months: int | None = None

    # expense_reduction
    monthly_saving: float | None = None          # amount saved per month on expenses


class SimulatorRequest(BaseModel):
    scenario_type: str   # one of the 6 types above
    params: ScenarioParams
    horizon_months: int = Field(12, ge=1, le=120, description="Projection horizon in months")


class MonthlyProjection(BaseModel):
    month: str           # "Month 1", "Month 2", ...
    cash_flow: float     # net cash flow
    cumulative_savings: float
    total_liabilities: float


class SimulatorResponse(BaseModel):
    scenario_type: str
    horizon_months: int
    # Baseline (current state)
    baseline_monthly_burden: float
    baseline_monthly_cash_flow: float
    # Projected
    projected_monthly_burden: float
    projected_monthly_cash_flow: float
    # Deltas
    cash_flow_delta: float
    total_savings_delta: float          # over horizon
    # Timeline
    monthly_projections: list[MonthlyProjection]
    # AI analysis
    ai_explanation: str
    ai_recommendations: list[str]
    # Warnings
    warnings: list[str]


# ── EMI calculator ────────────────────────────────────────────────────────────

def _emi(principal: float, annual_rate: float, months: int) -> float:
    """Standard reducing-balance EMI formula."""
    if annual_rate <= 0:
        return principal / months
    r = annual_rate / 12 / 100
    return principal * r * (1 + r) ** months / ((1 + r) ** months - 1)


# ── AI explanation generator ──────────────────────────────────────────────────

def _generate_ai_analysis(
    scenario_type: str,
    params: ScenarioParams,
    baseline: dict,
    projected: dict,
    horizon: int,
) -> tuple[str, list[str]]:
    """Generate AI explanation and recommendations for the simulation result."""
    if not getattr(settings, "OPENAI_API_KEY", ""):
        return _rule_based_analysis(scenario_type, baseline, projected, horizon)

    try:
        from langchain_openai import ChatOpenAI
        from langchain_core.messages import HumanMessage, SystemMessage
        from langchain_core.output_parsers import StrOutputParser
        import json

        llm = ChatOpenAI(
            model="gpt-4o-mini",
            temperature=0.3,
            openai_api_key=settings.OPENAI_API_KEY,
            max_tokens=800,
        )

        system = (
            "You are FinPilot AI, a precise financial planning assistant. "
            "Given a what-if simulation result, produce: "
            "1) A concise explanation (3-4 sentences) of the financial impact. "
            "2) Exactly 3 specific, actionable recommendations. "
            "Respond ONLY as valid JSON: {\"explanation\": \"...\", \"recommendations\": [\"...\", \"...\", \"...\"]}. "
            "No markdown, no preamble. Use ₹ for currency."
        )

        scenario_names = {
            "salary_change": "Salary Change",
            "new_loan": "New Loan / EMI",
            "major_purchase": "Major Purchase",
            "emi_prepayment": "EMI Prepayment",
            "investment": "Investment Plan",
            "expense_reduction": "Expense Reduction",
        }

        user_msg = (
            f"Scenario: {scenario_names.get(scenario_type, scenario_type)}\n"
            f"Horizon: {horizon} months\n\n"
            f"BASELINE (current state):\n"
            f"  Monthly income proxy: ₹{baseline['monthly_income']:,.0f}\n"
            f"  Monthly liability burden: ₹{baseline['monthly_burden']:,.0f}\n"
            f"  Monthly net cash flow: ₹{baseline['cash_flow']:,.0f}\n"
            f"  Overdue obligations: {baseline['overdue_count']}\n\n"
            f"PROJECTED (after scenario):\n"
            f"  Monthly liability burden: ₹{projected['monthly_burden']:,.0f}\n"
            f"  Monthly net cash flow: ₹{projected['cash_flow']:,.0f}\n"
            f"  Cash flow delta: ₹{projected['cash_flow'] - baseline['cash_flow']:+,.0f}/month\n"
            f"  Total savings impact over {horizon} months: ₹{projected['total_savings_delta']:+,.0f}\n\n"
            f"Scenario parameters: {params.model_dump(exclude_none=True)}\n"
            f"Generate explanation and 3 recommendations."
        )

        chain = llm | StrOutputParser()
        raw = chain.invoke([SystemMessage(content=system), HumanMessage(content=user_msg)])
        clean = raw.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
        result = json.loads(clean)
        return result.get("explanation", ""), result.get("recommendations", [])

    except Exception as exc:
        logger.warning("AI simulator analysis failed: %s", exc)

    return _rule_based_analysis(scenario_type, baseline, projected, horizon)


def _rule_based_analysis(
    scenario_type: str,
    baseline: dict,
    projected: dict,
    horizon: int,
) -> tuple[str, list[str]]:
    delta = projected["cash_flow"] - baseline["cash_flow"]
    total_delta = projected["total_savings_delta"]

    if delta >= 0:
        explanation = (
            f"This scenario improves your monthly cash flow by ₹{abs(delta):,.0f}. "
            f"Over {horizon} months you could accumulate an additional ₹{abs(total_delta):,.0f} in savings. "
            f"Your financial position strengthens, reducing pressure on upcoming obligations."
        )
        recs = [
            "Redirect the extra cash flow into an emergency fund (3-6 months of expenses).",
            "Consider SIP investments in index funds with the surplus.",
            "Use the breathing room to prepay high-interest obligations.",
        ]
    else:
        explanation = (
            f"This scenario reduces your monthly cash flow by ₹{abs(delta):,.0f}. "
            f"Over {horizon} months, the total impact is ₹{abs(total_delta):,.0f}. "
            f"Ensure your income covers the increased burden before proceeding."
        )
        recs = [
            "Build a 2-month cash buffer before committing to this scenario.",
            "Review and cut discretionary expenses to offset the new burden.",
            f"If possible, reduce the commitment amount or extend the tenure.",
        ]

    return explanation, recs


# ── Baseline calculator ───────────────────────────────────────────────────────

def _compute_baseline(obligations: list[Obligation], payments: list[PaymentHistory]) -> dict:
    """Compute current financial baseline from real data."""
    recurring = [o for o in obligations if o.frequency != FrequencyEnum.one_time]
    monthly_burden = sum(_mo(o.amount, o.frequency) for o in recurring)

    # Income proxy: average of monthly paid amounts over last 6 months
    today = date.today()
    cutoff = today - timedelta(days=180)
    recent_paid = [
        p for p in payments
        if p.payment_status == PaymentStatusEnum.success
        and p.paid_on and p.paid_on >= cutoff
    ]
    if recent_paid:
        months_with_data = max(1, len({(p.paid_on.year, p.paid_on.month) for p in recent_paid}))
        monthly_income = float(sum(p.amount_paid for p in recent_paid)) / months_with_data * 2.5
    else:
        # Fallback: use total obligation amount * 1.5 as income estimate
        monthly_income = monthly_burden * 1.5 or 30000.0

    overdue_count = sum(1 for o in obligations if o.status == StatusEnum.overdue)
    cash_flow = monthly_income - monthly_burden

    return {
        "monthly_income": monthly_income,
        "monthly_burden": monthly_burden,
        "cash_flow": cash_flow,
        "overdue_count": overdue_count,
    }


# ── Scenario processors ───────────────────────────────────────────────────────

def _process_salary_change(baseline: dict, params: ScenarioParams, horizon: int) -> dict:
    new_income = params.new_monthly_income or baseline["monthly_income"]
    new_cash_flow = new_income - baseline["monthly_burden"]
    return {
        "monthly_burden": baseline["monthly_burden"],
        "cash_flow": new_cash_flow,
        "total_savings_delta": (new_cash_flow - baseline["cash_flow"]) * horizon,
    }


def _process_new_loan(baseline: dict, params: ScenarioParams, horizon: int) -> dict:
    principal = params.loan_amount or 0
    tenure = params.loan_tenure_months or 24
    rate = params.loan_interest_rate or 10.0
    emi = _emi(principal, rate, tenure)
    new_burden = baseline["monthly_burden"] + emi
    new_cf = baseline["cash_flow"] - emi
    return {
        "monthly_burden": new_burden,
        "cash_flow": new_cf,
        "total_savings_delta": -emi * min(horizon, tenure),
    }


def _process_major_purchase(baseline: dict, params: ScenarioParams, horizon: int) -> dict:
    amount = params.purchase_amount or 0
    # One-time hit on cash flow in month 1
    new_cf = baseline["cash_flow"] - (amount / 1)  # impacts month 1 fully
    return {
        "monthly_burden": baseline["monthly_burden"],
        "cash_flow": baseline["cash_flow"],  # ongoing unchanged
        "total_savings_delta": -amount,       # one-time reduction
    }


def _process_emi_prepayment(
    baseline: dict,
    params: ScenarioParams,
    horizon: int,
    obligations: list[Obligation],
) -> dict:
    prepay_amount = params.prepayment_amount or 0
    # Find the obligation to prepay
    ob = None
    if params.obligation_id:
        ob = next((o for o in obligations if o.id == params.obligation_id), None)

    if ob:
        monthly_saving = _mo(ob.amount, ob.frequency)
        new_burden = baseline["monthly_burden"] - monthly_saving
        new_cf = baseline["cash_flow"] + monthly_saving
        savings_delta = monthly_saving * horizon - prepay_amount
    else:
        new_burden = baseline["monthly_burden"]
        new_cf = baseline["cash_flow"]
        savings_delta = 0

    return {
        "monthly_burden": new_burden,
        "cash_flow": new_cf,
        "total_savings_delta": savings_delta,
    }


def _process_investment(baseline: dict, params: ScenarioParams, horizon: int) -> dict:
    monthly_inv = params.monthly_investment or 0
    rate = (params.investment_return_rate or 12.0) / 12 / 100
    months = min(horizon, params.investment_horizon_months or horizon)

    # Opportunity cost: reduced cash flow, but investment grows
    if rate > 0:
        future_value = monthly_inv * ((1 + rate) ** months - 1) / rate * (1 + rate)
    else:
        future_value = monthly_inv * months

    new_cf = baseline["cash_flow"] - monthly_inv
    return {
        "monthly_burden": baseline["monthly_burden"] + monthly_inv,
        "cash_flow": new_cf,
        "total_savings_delta": future_value - monthly_inv * months,  # investment gain
    }


def _process_expense_reduction(baseline: dict, params: ScenarioParams, horizon: int) -> dict:
    saving = params.monthly_saving or 0
    new_burden = max(0, baseline["monthly_burden"] - saving)
    new_cf = baseline["cash_flow"] + saving
    return {
        "monthly_burden": new_burden,
        "cash_flow": new_cf,
        "total_savings_delta": saving * horizon,
    }


# ── Monthly projection builder ────────────────────────────────────────────────

def _build_projections(
    baseline_cf: float,
    projected_cf: float,
    horizon: int,
    scenario_type: str,
    projected_burden: float,
) -> list[MonthlyProjection]:
    projections = []
    cum_savings = 0.0
    for i in range(1, horizon + 1):
        # Major purchase hits month 1 hard
        if scenario_type == "major_purchase" and i == 1:
            cf = projected_cf  # already reduced total
        else:
            cf = projected_cf
        cum_savings += cf
        projections.append(MonthlyProjection(
            month=f"Month {i}",
            cash_flow=round(cf, 2),
            cumulative_savings=round(cum_savings, 2),
            total_liabilities=round(projected_burden, 2),
        ))
    return projections


# ── Main route ────────────────────────────────────────────────────────────────

VALID_SCENARIOS = {
    "salary_change", "new_loan", "major_purchase",
    "emi_prepayment", "investment", "expense_reduction"
}


@router.post("/run", response_model=SimulatorResponse)
def run_simulation(
    payload: SimulatorRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run a what-if financial simulation using real user data."""

    if payload.scenario_type not in VALID_SCENARIOS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Unknown scenario_type. Choose from: {sorted(VALID_SCENARIOS)}",
        )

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

    baseline = _compute_baseline(obligations, payments)
    warnings: list[str] = []
    params = payload.params

    # Dispatch to scenario processor
    if payload.scenario_type == "salary_change":
        projected = _process_salary_change(baseline, params, payload.horizon_months)
        if params.new_monthly_income and params.new_monthly_income < baseline["monthly_burden"]:
            warnings.append("New income is lower than your monthly obligations — high risk of default.")

    elif payload.scenario_type == "new_loan":
        projected = _process_new_loan(baseline, params, payload.horizon_months)
        if not params.loan_amount:
            raise HTTPException(422, "loan_amount is required for new_loan scenario")
        emi = projected["monthly_burden"] - baseline["monthly_burden"]
        if projected["cash_flow"] < 0:
            warnings.append(f"This EMI of ₹{emi:,.0f}/month will make your cash flow negative.")

    elif payload.scenario_type == "major_purchase":
        projected = _process_major_purchase(baseline, params, payload.horizon_months)
        if not params.purchase_amount:
            raise HTTPException(422, "purchase_amount is required for major_purchase scenario")
        if params.purchase_amount > baseline["cash_flow"] * 3:
            warnings.append("Purchase amount exceeds 3 months of net cash flow — consider financing.")

    elif payload.scenario_type == "emi_prepayment":
        projected = _process_emi_prepayment(baseline, params, payload.horizon_months, obligations)
        if params.obligation_id:
            ob = next((o for o in obligations if o.id == params.obligation_id), None)
            if not ob:
                raise HTTPException(404, f"Obligation {params.obligation_id} not found")

    elif payload.scenario_type == "investment":
        projected = _process_investment(baseline, params, payload.horizon_months)
        if not params.monthly_investment:
            raise HTTPException(422, "monthly_investment is required for investment scenario")
        if params.monthly_investment > baseline["cash_flow"] * 0.8:
            warnings.append("Investment amount exceeds 80% of your free cash flow — may strain liquidity.")

    elif payload.scenario_type == "expense_reduction":
        projected = _process_expense_reduction(baseline, params, payload.horizon_months)
        if not params.monthly_saving:
            raise HTTPException(422, "monthly_saving is required for expense_reduction scenario")

    # Build monthly projections
    projections = _build_projections(
        baseline["cash_flow"],
        projected["cash_flow"],
        payload.horizon_months,
        payload.scenario_type,
        projected["monthly_burden"],
    )

    # AI analysis
    explanation, recs = _generate_ai_analysis(
        payload.scenario_type, params, baseline, projected, payload.horizon_months
    )

    return SimulatorResponse(
        scenario_type=payload.scenario_type,
        horizon_months=payload.horizon_months,
        baseline_monthly_burden=round(baseline["monthly_burden"], 2),
        baseline_monthly_cash_flow=round(baseline["cash_flow"], 2),
        projected_monthly_burden=round(projected["monthly_burden"], 2),
        projected_monthly_cash_flow=round(projected["cash_flow"], 2),
        cash_flow_delta=round(projected["cash_flow"] - baseline["cash_flow"], 2),
        total_savings_delta=round(projected["total_savings_delta"], 2),
        monthly_projections=projections,
        ai_explanation=explanation,
        ai_recommendations=recs,
        warnings=warnings,
    )
