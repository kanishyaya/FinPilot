"""
Net Worth Tracker — Models

Two tables:
  • net_worth_assets    — bank balances, investments, property, vehicles, gold, etc.
  • net_worth_snapshots — monthly snapshot of total assets, liabilities, net worth

Liabilities are pulled live from DebtAccount (already exists in Phase 12).
"""
from datetime import datetime, date, timezone
from decimal import Decimal
from sqlalchemy import String, Numeric, Date, DateTime, ForeignKey, Enum as SAEnum, Boolean, Text, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.session import Base
import enum


class AssetTypeEnum(str, enum.Enum):
    bank_account   = "bank_account"
    fixed_deposit  = "fixed_deposit"
    mutual_fund    = "mutual_fund"
    stocks         = "stocks"
    ppf_epf        = "ppf_epf"
    nps            = "nps"
    crypto         = "crypto"
    property       = "property"
    vehicle        = "vehicle"
    gold           = "gold"
    insurance      = "insurance"   # surrender / maturity value
    other          = "other"


ASSET_TYPE_LABELS = {
    AssetTypeEnum.bank_account:  "Bank / Cash",
    AssetTypeEnum.fixed_deposit: "Fixed Deposit",
    AssetTypeEnum.mutual_fund:   "Mutual Funds",
    AssetTypeEnum.stocks:        "Stocks / Equity",
    AssetTypeEnum.ppf_epf:       "PPF / EPF",
    AssetTypeEnum.nps:           "NPS",
    AssetTypeEnum.crypto:        "Crypto",
    AssetTypeEnum.property:      "Property / Real Estate",
    AssetTypeEnum.vehicle:       "Vehicle",
    AssetTypeEnum.gold:          "Gold / Jewellery",
    AssetTypeEnum.insurance:     "Insurance (Value)",
    AssetTypeEnum.other:         "Other",
}


class NetWorthAsset(Base):
    __tablename__ = "net_worth_assets"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    name: Mapped[str] = mapped_column(String(150))
    asset_type: Mapped[AssetTypeEnum] = mapped_column(SAEnum(AssetTypeEnum), default=AssetTypeEnum.bank_account)
    current_value: Mapped[Decimal] = mapped_column(Numeric(16, 2))
    purchase_value: Mapped[Decimal | None] = mapped_column(Numeric(16, 2), nullable=True)
    purchase_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    currency: Mapped[str] = mapped_column(String(10), default="INR")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    user: Mapped["User"] = relationship(back_populates="net_worth_assets")


class NetWorthSnapshot(Base):
    """Monthly snapshot — one row per user per month for trend charts."""
    __tablename__ = "net_worth_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    snapshot_date: Mapped[date] = mapped_column(Date, index=True)   # first day of month
    total_assets: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    total_liabilities: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))
    net_worth: Mapped[Decimal] = mapped_column(Numeric(18, 2), default=Decimal("0"))

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    user: Mapped["User"] = relationship(back_populates="net_worth_snapshots")
