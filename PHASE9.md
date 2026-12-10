# Phase 9 — Analytics & Bug Fixes

## ✅ What's New

### Backend — `/api/analytics/overview`
**File:** `backend/app/api/routes/analytics.py`

Eight real-data analytics sections:

| Section | Description |
|---|---|
| `category_spending` | All-time + last-30-day totals per category |
| `monthly_liability_trend` | 12-month rolling breakdown (upcoming/paid/overdue/recurring/one-time) |
| `payment_history_stats` | Success rate, total paid, avg payment, method breakdown |
| `expense_summary` | Total obligations, recurring monthly burden, largest/smallest/avg |
| `recurring_obligations` | List with monthly-equivalent calculations (weekly × 52/12, etc.) |
| `payment_trend` | 12 months of actual paid amounts from `payment_history` table |
| `status_distribution` | Count + amount percentages for upcoming/paid/overdue |
| `top_obligations` | Top 5 obligations sorted by amount |

Zero mock data — all figures derived from real DB records.

### Backend — Bug Fixes

1. **Dashboard month arithmetic** (`backend/app/api/routes/dashboard.py`)
   - Replaced `timedelta(days=i*30)` drift with calendar-correct month decrement loop
   - Guarantees exactly 6 unique months with no duplicates regardless of the current date

2. **Webhook double-`await`** (`backend/app/api/routes/payments.py`)
   - After `raw_body = await request.body()`, switched from `await request.json()` (second await, raises error on consumed stream) to `json.loads(raw_body)` — the correct pattern

3. **Router registration** (`backend/app/api/router.py`)
   - Added `from app.api.routes import analytics` and `api_router.include_router(analytics.router)`

### Frontend — `/analytics` Page
**File:** `frontend/src/pages/AnalyticsPage.jsx`

Three tabbed sections built with Recharts:

| Tab | Charts & Tables |
|---|---|
| 📊 Spending Analysis | 12-month stacked bar chart, horizontal category bars, category donut, top-5 table |
| 💳 Payment Analytics | Area chart of paid amounts, method donut, status pie, status breakdown table |
| 🔁 Recurring Obligations | Monthly-burden KPIs, horizontal bar (monthly equiv.), sortable detail table |

### Frontend — Bug Fixes

1. **axiosClient 401 redirect** (`frontend/src/api/axiosClient.js`)
   - Added `window.location.href = '/login'` after clearing tokens so expired sessions redirect instead of silently breaking

2. **Navbar** (`frontend/src/components/Navbar.jsx`)
   - Added Analytics link with `📊` mobile emoji fallback

3. **App.jsx** (`frontend/src/App.jsx`)
   - Imported `AnalyticsPage` and registered `/analytics` as a protected route

### New API Client
**File:** `frontend/src/api/analytics.js`
- `getAnalyticsOverview()` — calls `GET /api/analytics/overview`

### Integration Test Suite
**File:** `backend/tests/test_phase9_integration.py`

58 tests across 10 test classes:

| Class | Tests | Coverage |
|---|---|---|
| `TestAuth` | 5 | Register, login, duplicate, bad password, /me |
| `TestCategories` | 8 | Full CRUD + cross-user 403/404 + auth guard |
| `TestObligations` | 10 | Full CRUD + 3× cross-user isolation + auth guard |
| `TestPaymentHistory` | 7 | CRUD + cross-user + wrong owner guard |
| `TestDashboard` | 5 | Empty, with data, 6-month window, no duplicates, auth |
| `TestAnalytics` | 10 | Structure, trends, % sums, cross-user isolation, top-5 cap |
| `TestForecast` | 5 | Structure + 30 daily / 8 weekly / 6 monthly counts |
| `TestNotifications` | 4 | Get, update, persist, auth guard |
| `TestChat` | 2 | Auth guard + graceful 503 on AI error |
| `TestRazorpay` | 2 | 502 on gateway down + 400 on bad signature |

## Running Tests

```bash
cd backend
pip install pytest httpx
pytest tests/test_phase9_integration.py -v
```

## API Reference

```
GET /api/analytics/overview
Authorization: Bearer <token>

Response 200:
{
  "category_spending": [...],
  "monthly_liability_trend": [...],   // 12 entries
  "payment_history_stats": { ... },
  "expense_summary": { ... },
  "recurring_obligations": [...],
  "payment_trend": [...],             // 12 entries
  "status_distribution": [...],       // 3 entries
  "top_obligations": [...]            // up to 5
}
```
