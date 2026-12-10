"""
Phase 15 — AI Budget Planner

Endpoints:
  GET    /api/budget/profile         — get saved budget profile (income + category limits)
  POST   /api/budget/profile         — save / update budget profile
  GET    /api/budget/status          — current-month spending vs limits per category
  POST   /api/budget/spending        — log an actual spend entry
  GET    /api/budget/spending        — list spend entries for current month
  DELETE /api/budget/spending/{id}   — delete a spend entry
  GET    /api/budget/ai-suggestions  — Gemini-powered suggestions + alerts
  GET    /api/budget/history         — month-by-month adherence history
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime, timezone
from decimal import Decimal
from calendar import monthrange
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.budget import BudgetProfile, BudgetSpend
from app.models.user import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/budget", tags=["Budget Planner"])

# ── Default categories ────────────────────────────────────────────────────────
DEFAULT_CATEGORIES = [
    "Housing", "Food & Dining", "Transportation", "Utilities",
    "Healthcare", "Education", "Entertainment", "Shopping",
    "Personal Care", "Insurance", "Savings / Investment", "Miscellaneous",
]

# ── Pydantic schemas ──────────────────────────────────────────────────────────

class BudgetProfileIn(BaseModel):
    monthly_income:   float = Field(..., ge=0)
    savings_goal_pct: float = Field(default=20, ge=0, le=100)
    category_limits:  dict[str, float] = Field(default_factory=dict)
    currency:         str = "INR"


class BudgetProfileOut(BaseModel):
    id:               int
    monthly_income:   float
    savings_goal_pct: float
    category_limits:  dict[str, float]
    currency:         str
    updated_at:       str
    model_config = {"from_attributes": True}


class SpendIn(BaseModel):
    category:    str   = Field(..., min_length=1, max_length=100)
    description: str | None = None
    amount:      float = Field(..., gt=0)
    spend_date:  date  = Field(default_factory=date.today)


class SpendOut(BaseModel):
    id:          int
    category:    str
    description: str | None
    amount:      float
    spend_date:  str
    created_at:  str
    model_config = {"from_attributes": True}


class CategoryStatus(BaseModel):
    category:  str
    limit:     float
    spent:     float
    remaining: float
    pct_used:  float
    alert:     bool


class BudgetStatusOut(BaseModel):
    month:            str
    monthly_income:   float
    savings_goal_pct: float
    savings_goal_amt: float
    total_budget:     float
    total_limit:      float
    total_spent:      float
    unallocated:      float
    categories:       list[CategoryStatus]
    currency:         str


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_or_create_profile(user_id: int, db: Session) -> BudgetProfile:
    profile = db.query(BudgetProfile).filter(BudgetProfile.user_id == user_id).first()
    if not profile:
        profile = BudgetProfile(
            user_id=user_id,
            monthly_income=0,
            savings_goal_pct=20,
            category_limits=json.dumps({c: 0 for c in DEFAULT_CATEGORIES}),
            currency="INR",
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


def _profile_to_out(p: BudgetProfile) -> BudgetProfileOut:
    limits = json.loads(p.category_limits or "{}") if p.category_limits else {}
    return BudgetProfileOut(
        id=p.id,
        monthly_income=float(p.monthly_income),
        savings_goal_pct=float(p.savings_goal_pct),
        category_limits={k: float(v) for k, v in limits.items()},
        currency=p.currency,
        updated_at=p.updated_at.isoformat() if p.updated_at else "",
    )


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


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/profile", response_model=BudgetProfileOut)
def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _profile_to_out(_get_or_create_profile(current_user.id, db))


@router.post("/profile", response_model=BudgetProfileOut)
def save_profile(
    payload: BudgetProfileIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(current_user.id, db)
    profile.monthly_income   = Decimal(str(payload.monthly_income))
    profile.savings_goal_pct = Decimal(str(payload.savings_goal_pct))
    profile.category_limits  = json.dumps({k: float(v) for k, v in payload.category_limits.items()})
    profile.currency         = payload.currency
    profile.updated_at       = datetime.now(timezone.utc)
    db.commit()
    db.refresh(profile)
    return _profile_to_out(profile)


@router.post("/spending", response_model=SpendOut, status_code=status.HTTP_201_CREATED)
def log_spend(
    payload: SpendIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(current_user.id, db)
    spend = BudgetSpend(
        profile_id=profile.id,
        user_id=current_user.id,
        category=payload.category,
        description=payload.description,
        amount=Decimal(str(payload.amount)),
        spend_date=payload.spend_date,
    )
    db.add(spend)
    db.commit()
    db.refresh(spend)
    return SpendOut(
        id=spend.id,
        category=spend.category,
        description=spend.description,
        amount=float(spend.amount),
        spend_date=spend.spend_date.isoformat(),
        created_at=spend.created_at.isoformat(),
    )


@router.get("/spending", response_model=list[SpendOut])
def list_spends(
    year:  int = Query(default=None),
    month: int = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = date.today()
    y = year  or today.year
    m = month or today.month
    first = date(y, m, 1)
    last  = date(y, m, monthrange(y, m)[1])

    rows = (
        db.query(BudgetSpend)
        .filter(
            BudgetSpend.user_id == current_user.id,
            BudgetSpend.spend_date >= first,
            BudgetSpend.spend_date <= last,
        )
        .order_by(BudgetSpend.spend_date.desc())
        .all()
    )
    return [
        SpendOut(
            id=s.id, category=s.category, description=s.description,
            amount=float(s.amount), spend_date=s.spend_date.isoformat(),
            created_at=s.created_at.isoformat(),
        )
        for s in rows
    ]


@router.delete("/spending/{spend_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_spend(
    spend_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    spend = db.query(BudgetSpend).filter(
        BudgetSpend.id == spend_id,
        BudgetSpend.user_id == current_user.id,
    ).first()
    if not spend:
        raise HTTPException(status_code=404, detail="Spend entry not found")
    db.delete(spend)
    db.commit()


@router.get("/status", response_model=BudgetStatusOut)
def budget_status(
    year:  int = Query(default=None),
    month: int = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    today = date.today()
    y = year  or today.year
    m = month or today.month
    first = date(y, m, 1)
    last  = date(y, m, monthrange(y, m)[1])

    profile = _get_or_create_profile(current_user.id, db)
    limits  = json.loads(profile.category_limits or "{}") if profile.category_limits else {}
    income  = float(profile.monthly_income)
    sav_pct = float(profile.savings_goal_pct)
    sav_amt = round(income * sav_pct / 100, 2)
    total_budget = round(income - sav_amt, 2)

    rows = (
        db.query(BudgetSpend.category, func.sum(BudgetSpend.amount).label("total"))
        .filter(
            BudgetSpend.user_id == current_user.id,
            BudgetSpend.spend_date >= first,
            BudgetSpend.spend_date <= last,
        )
        .group_by(BudgetSpend.category)
        .all()
    )
    spent_map: dict[str, float] = {r.category: float(r.total) for r in rows}

    total_limit = sum(float(v) for v in limits.values())
    total_spent = sum(spent_map.values())

    categories: list[CategoryStatus] = []
    for cat, lim in limits.items():
        lim_f = float(lim)
        spent = spent_map.get(cat, 0.0)
        pct   = (spent / lim_f * 100) if lim_f > 0 else 0.0
        categories.append(CategoryStatus(
            category=cat, limit=lim_f, spent=round(spent, 2),
            remaining=round(max(lim_f - spent, 0), 2),
            pct_used=round(pct, 1), alert=pct >= 80,
        ))

    for cat, spent in spent_map.items():
        if cat not in limits:
            categories.append(CategoryStatus(
                category=cat, limit=0, spent=round(spent, 2),
                remaining=0, pct_used=100, alert=True,
            ))

    return BudgetStatusOut(
        month=f"{y:04d}-{m:02d}",
        monthly_income=income, savings_goal_pct=sav_pct,
        savings_goal_amt=sav_amt, total_budget=total_budget,
        total_limit=total_limit, total_spent=round(total_spent, 2),
        unallocated=round(total_budget - total_limit, 2),
        categories=sorted(categories, key=lambda c: c.spent, reverse=True),
        currency=profile.currency,
    )


@router.get("/ai-suggestions")
def ai_suggestions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    today = date.today()
    y, m  = today.year, today.month
    first = date(y, m, 1)
    last  = date(y, m, monthrange(y, m)[1])

    profile = _get_or_create_profile(current_user.id, db)
    limits  = json.loads(profile.category_limits or "{}") if profile.category_limits else {}
    income  = float(profile.monthly_income)
    sav_pct = float(profile.savings_goal_pct)

    rows = (
        db.query(BudgetSpend.category, func.sum(BudgetSpend.amount).label("total"))
        .filter(
            BudgetSpend.user_id == current_user.id,
            BudgetSpend.spend_date >= first,
            BudgetSpend.spend_date <= last,
        )
        .group_by(BudgetSpend.category)
        .all()
    )
    spent_map    = {r.category: float(r.total) for r in rows}
    total_spent  = sum(spent_map.values())

    alerts = []
    for cat, lim in limits.items():
        lim_f = float(lim)
        spent = spent_map.get(cat, 0.0)
        pct   = spent / lim_f * 100 if lim_f > 0 else 0
        if pct >= 100:
            alerts.append(f"🚨 {cat}: EXCEEDED (₹{spent:,.0f} of ₹{lim_f:,.0f})")
        elif pct >= 80:
            alerts.append(f"⚠️ {cat}: {pct:.0f}% used (₹{spent:,.0f} of ₹{lim_f:,.0f})")

    if not getattr(settings, "GEMINI_API_KEY", ""):
        return _rule_based_suggestions(income, sav_pct, limits, spent_map, alerts)

    days_in_month  = last.day
    days_elapsed   = today.day
    days_remaining = days_in_month - days_elapsed
    daily_burn     = total_spent / days_elapsed if days_elapsed else 0
    projected_eom  = daily_burn * days_in_month

    cat_lines = "\n".join([
        f"  • {cat}: limit ₹{float(lim):,.0f}, spent ₹{spent_map.get(cat,0):,.0f} "
        f"({(spent_map.get(cat,0)/float(lim)*100 if float(lim) else 0):.0f}%)"
        for cat, lim in limits.items()
    ])

    prompt = f"""You are FinPilot AI, an expert Indian personal finance advisor.

Analyse the user's budget for {today.strftime('%B %Y')} and respond ONLY as valid JSON (no markdown):
{{"insights": "paragraph", "recommendations": ["rec1","rec2","rec3","rec4","rec5"], "projected_eom": number, "quick_win": "tip"}}

BUDGET PROFILE:
- Monthly income: ₹{income:,.0f}
- Savings goal: {sav_pct:.0f}% (₹{income*sav_pct/100:,.0f}/month)
- Spendable: ₹{income*(1-sav_pct/100):,.0f}

CATEGORY BREAKDOWN ({days_elapsed} of {days_in_month} days elapsed):
{cat_lines}

SUMMARY:
- Total spent: ₹{total_spent:,.0f} | Daily burn: ₹{daily_burn:,.0f} | Projected EOM: ₹{projected_eom:,.0f}
- Days remaining: {days_remaining} | Alerts: {', '.join(alerts) or 'None'}

Provide specific, actionable India-relevant advice. Each recommendation under 40 words."""

    raw = _call_gemini(prompt)
    if raw:
        try:
            clean = raw.strip().lstrip("```json").lstrip("```").rstrip("```").strip()
            data  = json.loads(clean)
            if data.get("insights") and data.get("recommendations"):
                data["alerts"]         = alerts
                data["days_elapsed"]   = days_elapsed
                data["days_remaining"] = days_remaining
                return data
        except Exception as exc:
            logger.warning("Gemini JSON parse failed: %s", exc)

    return _rule_based_suggestions(income, sav_pct, limits, spent_map, alerts)


def _rule_based_suggestions(
    income: float, sav_pct: float, limits: dict, spent_map: dict, alerts: list[str],
) -> dict[str, Any]:
    today          = date.today()
    days_elapsed   = today.day
    days_in_month  = monthrange(today.year, today.month)[1]
    days_remaining = days_in_month - days_elapsed
    total_spent    = sum(spent_map.values())
    daily_burn     = total_spent / days_elapsed if days_elapsed else 0
    projected_eom  = round(daily_burn * days_in_month, 2)
    total_budget   = income * (1 - sav_pct / 100)

    over = [c for c, lim in limits.items() if spent_map.get(c, 0) > float(lim) > 0]
    near = [c for c, lim in limits.items()
            if float(lim) > 0 and 0.8 <= spent_map.get(c, 0) / float(lim) < 1.0]

    recs = []
    if over:
        recs.append(f"You've exceeded your {over[0]} budget. Review and cut spending there immediately.")
    if near:
        recs.append(f"Your {near[0]} spending is near the limit. Slow purchases for the rest of the month.")
    if projected_eom > total_budget:
        recs.append(f"At current pace you'll spend ₹{projected_eom:,.0f}, exceeding ₹{total_budget:,.0f}. Reduce daily spend by ₹{(projected_eom-total_budget)/max(days_remaining,1):,.0f}.")
    recs.append("Log every expense in real-time — awareness alone reduces overspending by 15–20%.")
    recs.append(f"Automate ₹{income*sav_pct/100:,.0f} to savings on salary day so it's never at risk.")
    while len(recs) < 5:
        recs.append("Review your subscriptions and cancel unused ones to free up budget headroom.")

    health   = "on track" if total_spent <= total_budget * (days_elapsed / days_in_month) else "slightly over pace"
    insights = (
        f"You have spent ₹{total_spent:,.0f} in {today.strftime('%B')} ({days_elapsed}/{days_in_month} days). "
        f"Your budget is {health}. Projected month-end: ₹{projected_eom:,.0f} vs ₹{total_budget:,.0f} limit. "
        f"Focus on alert categories to stay within plan."
    )
    return {
        "insights": insights, "recommendations": recs[:5],
        "projected_eom": projected_eom,
        "quick_win": "Check UPI/bank statement for recurring charges you forgot to log.",
        "alerts": alerts, "days_elapsed": days_elapsed, "days_remaining": days_remaining,
    }


@router.get("/history")
def budget_history(
    months: int = Query(default=6, ge=1, le=24),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    today   = date.today()
    profile = _get_or_create_profile(current_user.id, db)
    income  = float(profile.monthly_income)
    sav_pct = float(profile.savings_goal_pct)
    budget  = income * (1 - sav_pct / 100)

    result = []
    for delta in range(months - 1, -1, -1):
        m = today.month - delta
        y = today.year
        while m <= 0:
            m += 12
            y -= 1
        first = date(y, m, 1)
        last  = date(y, m, monthrange(y, m)[1])
        row = (
            db.query(func.sum(BudgetSpend.amount).label("total"))
            .filter(
                BudgetSpend.user_id == current_user.id,
                BudgetSpend.spend_date >= first,
                BudgetSpend.spend_date <= last,
            )
            .first()
        )
        spent = float(row.total or 0)
        result.append({
            "month": f"{y:04d}-{m:02d}",
            "label": first.strftime("%b %Y"),
            "spent": round(spent, 2),
            "budget": round(budget, 2),
            "within_budget": spent <= budget,
        })
    return result
