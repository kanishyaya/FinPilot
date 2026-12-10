"""
Phase 13 — Financial Goal Manager

Endpoints:
  GET    /api/goals              — list all goals
  POST   /api/goals              — create a goal
  PUT    /api/goals/{id}         — update a goal
  DELETE /api/goals/{id}         — delete a goal
  POST   /api/goals/{id}/deposit — add savings to a goal
  GET    /api/goals/plan         — AI savings plan via Gemini
"""
from __future__ import annotations

import json
import logging
from datetime import date, timedelta
from decimal import Decimal
from math import ceil

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.financial_goal import FinancialGoal, GoalCategoryEnum, GoalStatusEnum
from app.models.user import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/goals", tags=["Financial Goals"])

# ── Pydantic schemas ──────────────────────────────────────────────────────────

class GoalCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    category: GoalCategoryEnum = GoalCategoryEnum.other
    description: str | None = None
    target_amount: float = Field(..., gt=0)
    current_savings: float = Field(default=0.0, ge=0)
    monthly_contribution: float = Field(default=0.0, ge=0)
    target_date: date | None = None
    priority: int = Field(default=2, ge=1, le=3)
    notes: str | None = None


class GoalUpdate(BaseModel):
    name: str | None = None
    category: GoalCategoryEnum | None = None
    description: str | None = None
    target_amount: float | None = None
    current_savings: float | None = None
    monthly_contribution: float | None = None
    target_date: date | None = None
    status: GoalStatusEnum | None = None
    priority: int | None = None
    notes: str | None = None


class DepositRequest(BaseModel):
    amount: float = Field(..., gt=0)


class GoalOut(BaseModel):
    id: int
    name: str
    category: str
    description: str | None
    target_amount: float
    current_savings: float
    monthly_contribution: float
    target_date: date | None
    start_date: date
    status: str
    currency: str
    priority: int
    notes: str | None
    progress_pct: float
    remaining_amount: float
    months_to_goal: int | None
    on_track: bool
    created_at: str

    model_config = {"from_attributes": True}


# ── Helpers ───────────────────────────────────────────────────────────────────

def _compute_months(remaining: float, monthly: float) -> int | None:
    if monthly <= 0 or remaining <= 0:
        return None
    return ceil(remaining / monthly)


def _is_on_track(goal: FinancialGoal) -> bool:
    if not goal.target_date:
        return True
    remaining = float(goal.target_amount) - float(goal.current_savings)
    if remaining <= 0:
        return True
    months_left = max(0, (goal.target_date - date.today()).days // 30)
    if months_left == 0:
        return False
    needed_monthly = remaining / months_left
    return float(goal.monthly_contribution) >= needed_monthly


def _to_out(g: FinancialGoal) -> GoalOut:
    target = float(g.target_amount)
    saved = float(g.current_savings)
    remaining = max(0.0, target - saved)
    progress = min(100.0, round((saved / target) * 100, 1)) if target > 0 else 0.0
    monthly = float(g.monthly_contribution)

    return GoalOut(
        id=g.id,
        name=g.name,
        category=g.category.value,
        description=g.description,
        target_amount=target,
        current_savings=saved,
        monthly_contribution=monthly,
        target_date=g.target_date,
        start_date=g.start_date,
        status=g.status.value,
        currency=g.currency,
        priority=g.priority,
        notes=g.notes,
        progress_pct=progress,
        remaining_amount=remaining,
        months_to_goal=_compute_months(remaining, monthly),
        on_track=_is_on_track(g),
        created_at=g.created_at.isoformat(),
    )


def _get_or_404(db: Session, goal_id: int, user_id: int) -> FinancialGoal:
    g = db.query(FinancialGoal).filter(
        FinancialGoal.id == goal_id,
        FinancialGoal.user_id == user_id,
    ).first()
    if not g:
        raise HTTPException(404, "Goal not found")
    return g


# ── Gemini AI ─────────────────────────────────────────────────────────────────

def _call_gemini(prompt: str) -> str:
    try:
        import google.generativeai as genai
        genai.configure(api_key=settings.GEMINI_API_KEY)
        model = genai.GenerativeModel("gemini-2.0-flash")
        response = model.generate_content(prompt)
        return response.text.strip()
    except ImportError:
        logger.warning("google-generativeai not installed")
        return ""
    except Exception as exc:
        logger.warning("Gemini call failed: %s", exc)
        return ""


def _gemini_savings_plan(goals: list[GoalOut]) -> dict:
    """Generate AI savings plan and insights for user's goals."""
    if not getattr(settings, "GEMINI_API_KEY", ""):
        return _rule_based_plan(goals)

    goal_lines = "\n".join([
        f"  • {g.name} ({g.category}): target ₹{g.target_amount:,.0f}, "
        f"saved ₹{g.current_savings:,.0f} ({g.progress_pct:.0f}%), "
        f"monthly ₹{g.monthly_contribution:,.0f}, "
        f"deadline {g.target_date or 'flexible'}, "
        f"priority {'High' if g.priority == 1 else 'Medium' if g.priority == 2 else 'Low'}"
        for g in goals
    ])

    total_monthly = sum(g.monthly_contribution for g in goals)
    total_target = sum(g.target_amount for g in goals)
    total_saved = sum(g.current_savings for g in goals)
    at_risk = [g for g in goals if not g.on_track and g.status == "active"]

    prompt = f"""You are FinPilot AI, an expert Indian personal finance advisor specialising in savings goal planning.

Analyse the user's financial goals and provide:
1. A concise insight paragraph (4-5 sentences) about their overall savings strategy, risks, and opportunities. Use ₹ symbol and be specific.
2. Exactly 5 actionable, personalised recommendations to help them achieve their goals faster.
3. For each active goal, suggest an optimal monthly contribution (integer ₹ value).

Respond ONLY as valid JSON (no markdown, no backticks):
{{"insights": "paragraph here", "recommendations": ["rec1","rec2","rec3","rec4","rec5"], "suggested_contributions": {{"goal_name": monthly_amount_int}}}}

USER GOALS:
{goal_lines}

PORTFOLIO SUMMARY:
- Total target: ₹{total_target:,.0f}
- Total saved so far: ₹{total_saved:,.0f} ({round(total_saved/total_target*100 if total_target else 0, 1)}%)
- Current monthly commitment: ₹{total_monthly:,.0f}/month
- Goals at risk (behind schedule): {len(at_risk)} of {len(goals)}
- At-risk goals: {', '.join(g.name for g in at_risk) or 'None'}

Provide specific, actionable, India-relevant advice. Consider SIP, PPF, FD, emergency fund rules of thumb.
Keep each recommendation under 35 words."""

    raw = _call_gemini(prompt)
    if not raw:
        return _rule_based_plan(goals)

    try:
        clean = raw.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
        data = json.loads(clean)
        if data.get("insights") and data.get("recommendations"):
            return data
    except Exception as exc:
        logger.warning("Gemini JSON parse failed: %s", exc)

    return _rule_based_plan(goals)


def _rule_based_plan(goals: list[GoalOut]) -> dict:
    at_risk = [g for g in goals if not g.on_track and g.status == "active"]
    total_monthly = sum(g.monthly_contribution for g in goals)

    recs = [
        "Automate monthly transfers on salary day to each goal account to build discipline.",
        "Review your goals quarterly and adjust contributions as income grows.",
        "Keep emergency fund (3-6 months expenses) as top priority before other goals.",
        f"You're committing ₹{total_monthly:,.0f}/month — consider increasing by 10% each year.",
        "Use high-yield savings accounts or liquid mutual funds for short-term goals.",
    ]
    if at_risk:
        recs[0] = f"Goals '{', '.join(g.name for g in at_risk[:2])}' are behind schedule — increase their monthly contributions immediately."

    insights = (
        f"You have {len(goals)} financial goal{'s' if len(goals) != 1 else ''} with a combined target of "
        f"₹{sum(g.target_amount for g in goals):,.0f}. "
        f"Your current monthly commitment is ₹{total_monthly:,.0f}. "
        f"{'All goals appear on track.' if not at_risk else f'{len(at_risk)} goal(s) need higher contributions to meet deadlines.'} "
        f"Prioritise high-priority goals and automate contributions to stay consistent."
    )

    return {
        "insights": insights,
        "recommendations": recs,
        "suggested_contributions": {g.name: int(g.remaining_amount / max(1, g.months_to_goal or 12)) for g in goals if g.status == "active"},
    }


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("", response_model=list[GoalOut])
def list_goals(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    goals = db.query(FinancialGoal).filter(
        FinancialGoal.user_id == current_user.id,
    ).order_by(FinancialGoal.priority, FinancialGoal.created_at).all()
    return [_to_out(g) for g in goals]


@router.post("", response_model=GoalOut, status_code=201)
def create_goal(
    body: GoalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    g = FinancialGoal(
        user_id=current_user.id,
        name=body.name,
        category=body.category,
        description=body.description,
        target_amount=Decimal(str(body.target_amount)),
        current_savings=Decimal(str(body.current_savings)),
        monthly_contribution=Decimal(str(body.monthly_contribution)),
        target_date=body.target_date,
        start_date=date.today(),
        priority=body.priority,
        notes=body.notes,
    )
    db.add(g)
    db.commit()
    db.refresh(g)
    return _to_out(g)


@router.put("/{goal_id}", response_model=GoalOut)
def update_goal(
    goal_id: int,
    body: GoalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    g = _get_or_404(db, goal_id, current_user.id)
    for field, value in body.model_dump(exclude_none=True).items():
        if field in ("target_amount", "current_savings", "monthly_contribution") and value is not None:
            setattr(g, field, Decimal(str(value)))
        else:
            setattr(g, field, value)
    # Auto-complete if savings reached target
    if float(g.current_savings) >= float(g.target_amount):
        g.status = GoalStatusEnum.completed
    db.commit()
    db.refresh(g)
    return _to_out(g)


@router.delete("/{goal_id}", status_code=204)
def delete_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    g = _get_or_404(db, goal_id, current_user.id)
    db.delete(g)
    db.commit()


@router.post("/{goal_id}/deposit", response_model=GoalOut)
def deposit_to_goal(
    goal_id: int,
    body: DepositRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    g = _get_or_404(db, goal_id, current_user.id)
    g.current_savings = Decimal(str(float(g.current_savings) + body.amount))
    if float(g.current_savings) >= float(g.target_amount):
        g.status = GoalStatusEnum.completed
    db.commit()
    db.refresh(g)
    return _to_out(g)


@router.get("/plan")
def get_savings_plan(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return AI-powered savings plan for all active goals."""
    goals = db.query(FinancialGoal).filter(
        FinancialGoal.user_id == current_user.id,
        FinancialGoal.status == GoalStatusEnum.active,
    ).order_by(FinancialGoal.priority).all()

    if not goals:
        return {"insights": "No active goals found. Create your first financial goal to get a personalised savings plan.", "recommendations": [], "suggested_contributions": {}}

    goals_out = [_to_out(g) for g in goals]
    return _gemini_savings_plan(goals_out)
