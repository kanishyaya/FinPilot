"""
Phase 14 — Net Worth Tracker

Endpoints:
  GET    /api/net-worth                   — full summary (assets, liabilities, net worth, breakdown)
  GET    /api/net-worth/assets            — list user's assets
  POST   /api/net-worth/assets            — create asset
  PUT    /api/net-worth/assets/{id}       — update asset
  DELETE /api/net-worth/assets/{id}       — delete asset
  POST   /api/net-worth/snapshot          — save monthly snapshot (call after updating values)
  GET    /api/net-worth/history           — monthly snapshot history (for trend chart)

Liabilities come from DebtAccount (Phase 12) — no duplication.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.debt_account import DebtAccount
from app.models.net_worth import AssetTypeEnum, NetWorthAsset, NetWorthSnapshot
from app.models.user import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/net-worth", tags=["Net Worth"])

# ── Asset type display metadata ───────────────────────────────────────────────

ASSET_META: dict[str, dict] = {
    "bank_account":  {"label": "Bank / Cash",         "icon": "🏦", "group": "liquid"},
    "fixed_deposit": {"label": "Fixed Deposit",        "icon": "📋", "group": "liquid"},
    "mutual_fund":   {"label": "Mutual Funds",         "icon": "📈", "group": "investments"},
    "stocks":        {"label": "Stocks / Equity",      "icon": "📊", "group": "investments"},
    "ppf_epf":       {"label": "PPF / EPF",            "icon": "🏛️", "group": "retirement"},
    "nps":           {"label": "NPS",                  "icon": "🛡️", "group": "retirement"},
    "crypto":        {"label": "Crypto",               "icon": "₿",  "group": "investments"},
    "property":      {"label": "Property / Real Estate","icon": "🏠", "group": "physical"},
    "vehicle":       {"label": "Vehicle",              "icon": "🚗", "group": "physical"},
    "gold":          {"label": "Gold / Jewellery",     "icon": "🥇", "group": "physical"},
    "insurance":     {"label": "Insurance (Value)",    "icon": "🔐", "group": "liquid"},
    "other":         {"label": "Other",                "icon": "💼", "group": "other"},
}

LIABILITY_META: dict[str, str] = {
    "home_loan":       "Home Loan",
    "car_loan":        "Car Loan",
    "personal_loan":   "Personal Loan",
    "credit_card":     "Credit Card",
    "education_loan":  "Education Loan",
    "business_loan":   "Business Loan",
    "emi":             "EMI",
    "other":           "Other Debt",
}

# ── Pydantic schemas ──────────────────────────────────────────────────────────

class AssetCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    asset_type: AssetTypeEnum = AssetTypeEnum.bank_account
    current_value: float = Field(..., ge=0)
    purchase_value: float | None = None
    purchase_date: date | None = None
    currency: str = "INR"
    notes: str | None = None


class AssetUpdate(BaseModel):
    name: str | None = None
    asset_type: AssetTypeEnum | None = None
    current_value: float | None = None
    purchase_value: float | None = None
    purchase_date: date | None = None
    notes: str | None = None


def _asset_out(a: NetWorthAsset) -> dict:
    meta = ASSET_META.get(a.asset_type.value, {})
    gain = None
    gain_pct = None
    if a.purchase_value and float(a.purchase_value) > 0:
        gain = float(a.current_value) - float(a.purchase_value)
        gain_pct = round(gain / float(a.purchase_value) * 100, 2)
    return {
        "id": a.id,
        "name": a.name,
        "asset_type": a.asset_type.value,
        "label": meta.get("label", a.asset_type.value),
        "icon": meta.get("icon", "💼"),
        "group": meta.get("group", "other"),
        "current_value": float(a.current_value),
        "purchase_value": float(a.purchase_value) if a.purchase_value else None,
        "purchase_date": a.purchase_date.isoformat() if a.purchase_date else None,
        "unrealised_gain": gain,
        "unrealised_gain_pct": gain_pct,
        "currency": a.currency,
        "notes": a.notes,
        "created_at": a.created_at.isoformat(),
        "updated_at": a.updated_at.isoformat(),
    }


def _build_summary(assets: list[NetWorthAsset], debts: list[DebtAccount]) -> dict:
    """Compute full net worth summary from live records."""
    total_assets = sum(float(a.current_value) for a in assets)
    total_liabilities = sum(float(d.outstanding_balance) for d in debts if d.is_active)
    net_worth = total_assets - total_liabilities

    # Asset breakdown by group
    group_totals: dict[str, float] = {}
    type_totals: dict[str, float] = {}
    for a in assets:
        g = ASSET_META.get(a.asset_type.value, {}).get("group", "other")
        group_totals[g] = group_totals.get(g, 0) + float(a.current_value)
        lbl = ASSET_META.get(a.asset_type.value, {}).get("label", a.asset_type.value)
        type_totals[lbl] = type_totals.get(lbl, 0) + float(a.current_value)

    asset_breakdown = [
        {"name": k, "value": round(v, 2)}
        for k, v in sorted(type_totals.items(), key=lambda x: -x[1])
    ]

    # Liability breakdown by debt type
    liability_breakdown: dict[str, float] = {}
    for d in debts:
        if not d.is_active:
            continue
        lbl = LIABILITY_META.get(d.debt_type.value, "Other Debt")
        liability_breakdown[lbl] = liability_breakdown.get(lbl, 0) + float(d.outstanding_balance)

    liability_chart = [
        {"name": k, "value": round(v, 2)}
        for k, v in sorted(liability_breakdown.items(), key=lambda x: -x[1])
    ]

    return {
        "total_assets": round(total_assets, 2),
        "total_liabilities": round(total_liabilities, 2),
        "net_worth": round(net_worth, 2),
        "asset_breakdown": asset_breakdown,
        "liability_breakdown": liability_chart,
        "group_totals": {k: round(v, 2) for k, v in group_totals.items()},
        "as_of": date.today().isoformat(),
    }


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/summary")
def get_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    assets = db.query(NetWorthAsset).filter(
        NetWorthAsset.user_id == current_user.id,
        NetWorthAsset.is_active == True,
    ).all()
    debts = db.query(DebtAccount).filter(
        DebtAccount.user_id == current_user.id,
        DebtAccount.is_active == True,
    ).all()
    return _build_summary(assets, debts)


@router.get("/assets")
def list_assets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    assets = db.query(NetWorthAsset).filter(
        NetWorthAsset.user_id == current_user.id,
        NetWorthAsset.is_active == True,
    ).order_by(NetWorthAsset.asset_type, NetWorthAsset.name).all()
    return [_asset_out(a) for a in assets]


@router.post("/assets", status_code=status.HTTP_201_CREATED)
def create_asset(
    body: AssetCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    asset = NetWorthAsset(
        user_id=current_user.id,
        name=body.name,
        asset_type=body.asset_type,
        current_value=Decimal(str(body.current_value)),
        purchase_value=Decimal(str(body.purchase_value)) if body.purchase_value is not None else None,
        purchase_date=body.purchase_date,
        currency=body.currency,
        notes=body.notes,
    )
    db.add(asset)
    db.commit()
    db.refresh(asset)
    return _asset_out(asset)


@router.put("/assets/{asset_id}")
def update_asset(
    asset_id: int,
    body: AssetUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    asset = db.query(NetWorthAsset).filter(
        NetWorthAsset.id == asset_id,
        NetWorthAsset.user_id == current_user.id,
    ).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")

    if body.name is not None:
        asset.name = body.name
    if body.asset_type is not None:
        asset.asset_type = body.asset_type
    if body.current_value is not None:
        asset.current_value = Decimal(str(body.current_value))
    if body.purchase_value is not None:
        asset.purchase_value = Decimal(str(body.purchase_value))
    if body.purchase_date is not None:
        asset.purchase_date = body.purchase_date
    if body.notes is not None:
        asset.notes = body.notes
    asset.updated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(asset)
    return _asset_out(asset)


@router.delete("/assets/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_asset(
    asset_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    asset = db.query(NetWorthAsset).filter(
        NetWorthAsset.id == asset_id,
        NetWorthAsset.user_id == current_user.id,
    ).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    asset.is_active = False
    asset.updated_at = datetime.now(timezone.utc)
    db.commit()


@router.post("/snapshot")
def save_snapshot(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upsert a monthly snapshot for the current month."""
    assets = db.query(NetWorthAsset).filter(
        NetWorthAsset.user_id == current_user.id,
        NetWorthAsset.is_active == True,
    ).all()
    debts = db.query(DebtAccount).filter(
        DebtAccount.user_id == current_user.id,
        DebtAccount.is_active == True,
    ).all()

    today = date.today()
    snap_date = date(today.year, today.month, 1)
    total_assets = Decimal(str(sum(float(a.current_value) for a in assets)))
    total_liabilities = Decimal(str(sum(float(d.outstanding_balance) for d in debts)))
    net_worth = total_assets - total_liabilities

    existing = db.query(NetWorthSnapshot).filter(
        NetWorthSnapshot.user_id == current_user.id,
        NetWorthSnapshot.snapshot_date == snap_date,
    ).first()

    if existing:
        existing.total_assets = total_assets
        existing.total_liabilities = total_liabilities
        existing.net_worth = net_worth
    else:
        snap = NetWorthSnapshot(
            user_id=current_user.id,
            snapshot_date=snap_date,
            total_assets=total_assets,
            total_liabilities=total_liabilities,
            net_worth=net_worth,
            created_at=datetime.now(timezone.utc),
        )
        db.add(snap)

    db.commit()
    return {
        "snapshot_date": snap_date.isoformat(),
        "total_assets": float(total_assets),
        "total_liabilities": float(total_liabilities),
        "net_worth": float(net_worth),
    }


@router.get("/history")
def get_history(
    months: int = 12,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return up to `months` monthly snapshots for trend charts."""
    rows = (
        db.query(NetWorthSnapshot)
        .filter(NetWorthSnapshot.user_id == current_user.id)
        .order_by(NetWorthSnapshot.snapshot_date.desc())
        .limit(months)
        .all()
    )
    rows.reverse()

    return [
        {
            "month": r.snapshot_date.strftime("%b %Y"),
            "snapshot_date": r.snapshot_date.isoformat(),
            "total_assets": float(r.total_assets),
            "total_liabilities": float(r.total_liabilities),
            "net_worth": float(r.net_worth),
        }
        for r in rows
    ]
