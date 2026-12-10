# Phase 7 — Cash Flow Forecasting & AI Insights

## Overview

Phase 7 adds a deterministic **cash flow forecasting engine** and a rule-based
**financial insights analyzer** to FinPilot. Future outflows are projected from the
user's actual obligation records — no numbers are fabricated.

---

## What's new

### Backend

| File | Purpose |
|---|---|
| `app/forecasting/engine.py` | Projects recurring obligations forward by frequency |
| `app/forecasting/insights.py` | Derives up to 6 data-driven financial insights |
| `app/schemas/forecast.py` | Pydantic response models |
| `app/api/routes/forecast.py` | `GET /api/forecast` — JWT-protected |

### Frontend

| File | Purpose |
|---|---|
| `src/api/forecast.js` | `getForecast()` API client |
| `src/pages/ForecastPage.jsx` | Full forecast page with 4 charts + insights + table |
| `DashboardPage.jsx` (modified) | Embedded forecast preview widget + alert insights |
| `Navbar.jsx` (modified) | "Forecast" nav link |
| `App.jsx` (modified) | `/forecast` route |

---

## Forecasting logic

### Recurring projection (`engine.py`)

Each non-paid obligation is projected forward using its `frequency` field:

| Frequency | Projection rule |
|---|---|
| `one_time` | Only appears once, on its `due_date` |
| `weekly` | Every 7 days from `due_date` |
| `monthly` | Same day each month (clamped to month end) |
| `quarterly` | Every 3 months |
| `yearly` | Same date next year |

Overdue obligations project from **today** (not their past due date) so they
appear in the current/upcoming window rather than only in the past.

### API response structure

```json
{
  "weekly":  [ { "week_label", "week_start", "week_end", "total", "entry_count", "entries": [...] } ],
  "monthly": [ { "month_label", "month_start", "month_end", "total", "entry_count", "entries": [...] } ],
  "daily_30": [ { "date", "label", "total" } ],
  "high_value_upcoming": [ { ... } ],
  "insights": [ { "type", "severity", "title", "detail", "icon", "value" } ]
}
```

---

## Insight types

| Type | Condition | Severity |
|---|---|---|
| `overdue_risk` | Any overdue obligations exist | 🚨 alert |
| `high_value_upcoming` | Payment ≥ ₹10,000 due in 14 days | ⚠️ warning |
| `cash_crunch_week` | A week has ≥1.5× average weekly outflow | ⚠️ warning |
| `spending_trend` | Month-over-month change ≥ 2% | 📈/📉 info/warning |
| `largest_upcoming_month` | Peak future month identified | 🗓️ info |
| `payment_reliability` | On-time payment ratio < 70% or ≥ 95% | ⚠️/✅ |
| `category_concentration` | One category > 50% of obligations | 📊 info |

Insights are severity-sorted (alert → warning → info) and capped at 6.

---

## No new dependencies

Phase 7 uses only stdlib (`calendar`, `datetime`, `decimal`, `collections`).
No new pip packages are required.

---

## Setup & running

No additional setup beyond Phase 6 is needed. The `/api/forecast` endpoint is
available as soon as the backend restarts.

```bash
# Restart backend (if running)
uvicorn app.main:app --reload --port 8000

# Navigate to the Forecast page
open http://localhost:5173/forecast
```

---

## Testing

### 1. Manual API test

```bash
# Get a token
TOKEN=$(curl -s -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"yourpassword"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# Fetch forecast
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8000/api/forecast | python3 -m json.tool | head -80
```

### 2. Engine unit test

Save as `test_forecast_engine.py` in the backend root and run with `python`:

```python
from datetime import date, timedelta
from decimal import Decimal
from app.forecasting.engine import ForecastEngine, _next_occurrences
from app.models.obligation import FrequencyEnum

# Test monthly recurrence
today = date.today()
dates = _next_occurrences(today, FrequencyEnum.monthly, today, today + timedelta(days=180))
assert len(dates) == 6, f"Expected 6 monthly dates, got {len(dates)}"

# Test weekly recurrence
dates = _next_occurrences(today, FrequencyEnum.weekly, today, today + timedelta(weeks=8))
assert len(dates) == 9, f"Expected 9 weekly dates (0–8 weeks), got {len(dates)}"

# Test one_time outside window
dates = _next_occurrences(today - timedelta(days=10), FrequencyEnum.one_time, today, today + timedelta(days=30))
assert dates == [], "one_time in past should not appear in future window"

print("✓ All engine tests passed")
```

Run it:
```bash
cd backend
PYTHONPATH=. python test_forecast_engine.py
```

### 3. Insights test

```bash
# With obligations in the DB, call the endpoint and check insights array
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8000/api/forecast \
  | python3 -c "import sys,json; d=json.load(sys.stdin); print('Insights:', len(d['insights'])); [print(f\"  {i['severity'].upper()}: {i['title']}\") for i in d['insights']]"
```

### 4. Security: cross-user isolation

```bash
# User A's token should never return User B's forecast
# Log in as User B and confirm different totals
TOKEN_B=$(curl -s -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"userb@example.com","password":"passwordb"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

curl -s -H "Authorization: Bearer $TOKEN_B" \
  http://localhost:8000/api/forecast | python3 -c \
  "import sys,json; d=json.load(sys.stdin); print('User B monthly total:', d['monthly'][0]['total'])"
```

### 5. Edge cases covered

- User with no obligations → all totals 0, empty insights list
- User with only paid obligations → no projections (paid = done)
- Month-end clamping → Feb 28/29 handled by `_add_months`
- Overdue obligations → projected from today instead of past due date

---

## Dashboard integration

The existing `DashboardPage` now:
- Fetches `/api/forecast` in parallel with existing calls (non-fatal: if it
  fails, the rest of the dashboard still loads)
- Renders a `ForecastPreview` widget at the bottom showing:
  - 6-month mini bar chart
  - Up to 2 alert/warning insights
  - Link to the full Forecast page

---

## Phase compatibility

All Phase 1–7 functionality is preserved:
- Auth (Ph 1/2) ✅ · Obligations/categories (Ph 3) ✅
- Dashboard/payments (Ph 4) ✅ · Notifications/Celery (Ph 5) ✅
- AI Assistant / RAG (Ph 6) ✅ · Cash Flow Forecasting (Ph 7) ✅
