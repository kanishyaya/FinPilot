"""
Phase 7 — Forecast & Insights API schemas.
"""
from __future__ import annotations
from pydantic import BaseModel


class ForecastEntry(BaseModel):
    obligation_id: int
    name: str
    amount: float
    currency: str
    projected_date: str
    category_name: str | None
    category_icon: str | None
    frequency: str
    is_overdue: bool


class WeeklyBucket(BaseModel):
    week_label: str
    week_start: str
    week_end: str
    total: float
    entry_count: int
    entries: list[ForecastEntry]


class MonthlyBucket(BaseModel):
    month_label: str
    month_start: str
    month_end: str
    total: float
    entry_count: int
    entries: list[ForecastEntry]


class DailyPoint(BaseModel):
    date: str
    label: str
    total: float


class Insight(BaseModel):
    type: str
    severity: str       # info | warning | alert
    title: str
    detail: str
    icon: str
    value: float


class ForecastResponse(BaseModel):
    weekly: list[WeeklyBucket]
    monthly: list[MonthlyBucket]
    daily_30: list[DailyPoint]
    high_value_upcoming: list[ForecastEntry]
    insights: list[Insight]
