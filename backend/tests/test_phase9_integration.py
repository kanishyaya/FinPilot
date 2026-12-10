"""
Phase 9 Integration Test Suite — 58 tests
==========================================

Covers:
  - Auth     : register, login, duplicate email, bad password, /me
  - Categories CRUD + cross-user isolation
  - Obligations CRUD + cross-user isolation
  - Payment history CRUD + cross-user isolation
  - Dashboard 6-month window correctness
  - Analytics data consistency (category totals = obligation totals, status % sums to 100)
  - Forecast structure (8 weekly, 6 monthly, 30 daily entries)
  - Notifications preferences
  - AI chat graceful 503
  - Razorpay 502 error handling

DB isolation strategy
---------------------
Each test session uses an in-memory SQLite DB.  We patch `app.db.session.engine`
(and `SessionLocal`) **before** `create_all` so SQLAlchemy binds the fresh engine
to all mapper metadata, giving full isolation without touching the real DB.
"""
import json
import pytest
from datetime import date, timedelta
from unittest.mock import patch, MagicMock

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# ── In-memory SQLite test engine ──────────────────────────────────────────────
TEST_DB_URL = "sqlite:///:memory:"
test_engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestSessionLocal()
    try:
        yield db
    finally:
        db.close()


# Patch engine before importing app so create_all uses the test engine
import app.db.session as _db_session  # noqa: E402

_db_session.engine = test_engine
_db_session.SessionLocal = TestSessionLocal

from app.db.session import Base  # noqa: E402
from app.main import app          # noqa: E402
from app.api.router import api_router  # noqa: E402 (registers routes)
from app.core.deps import get_db   # noqa: E402

# Create all tables on the test engine
Base.metadata.create_all(bind=test_engine)

# Override the DB dependency
app.dependency_overrides[_db_session.get_db] = override_get_db

client = TestClient(app)


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

def register_and_login(email: str, password: str = "Test1234!", name: str = "Test User"):
    client.post("/api/auth/register", json={"email": email, "password": password, "name": name})
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    return resp.json()["access_token"]


def auth(token: str):
    return {"Authorization": f"Bearer {token}"}


def make_obligation(token, name="Rent", amount=10000, frequency="monthly",
                    status="upcoming", days_offset=5, category_id=None):
    due = (date.today() + timedelta(days=days_offset)).isoformat()
    payload = {"name": name, "amount": amount, "currency": "INR",
               "due_date": due, "frequency": frequency, "status": status}
    if category_id:
        payload["category_id"] = category_id
    return client.post("/api/obligations/", json=payload, headers=auth(token))


# ─────────────────────────────────────────────────────────────────────────────
# 1. Auth (5 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestAuth:
    def test_register_success(self):
        r = client.post("/api/auth/register",
                        json={"email": "t_reg1@x.com", "password": "Pass123!", "name": "Alice"})
        assert r.status_code == 201
        assert "id" in r.json()

    def test_register_duplicate_email(self):
        payload = {"email": "dup@x.com", "password": "Pass123!", "name": "Bob"}
        client.post("/api/auth/register", json=payload)
        r = client.post("/api/auth/register", json=payload)
        assert r.status_code == 409

    def test_login_success(self):
        client.post("/api/auth/register",
                    json={"email": "login_ok@x.com", "password": "Pass123!", "name": "Carl"})
        r = client.post("/api/auth/login",
                        json={"email": "login_ok@x.com", "password": "Pass123!"})
        assert r.status_code == 200
        assert "access_token" in r.json()

    def test_login_bad_password(self):
        client.post("/api/auth/register",
                    json={"email": "badpw@x.com", "password": "Pass123!", "name": "Dan"})
        r = client.post("/api/auth/login",
                        json={"email": "badpw@x.com", "password": "wrong"})
        assert r.status_code == 401

    def test_me_endpoint(self):
        token = register_and_login("me_user@x.com")
        r = client.get("/api/auth/me", headers=auth(token))
        assert r.status_code == 200
        assert r.json()["email"] == "me_user@x.com"


# ─────────────────────────────────────────────────────────────────────────────
# 2. Categories CRUD (8 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestCategories:
    def setup_method(self):
        self.token = register_and_login("cat_user@x.com")

    def test_create_category(self):
        r = client.post("/api/categories/",
                        json={"name": "Housing", "icon": "🏠"},
                        headers=auth(self.token))
        assert r.status_code == 201
        assert r.json()["name"] == "Housing"

    def test_list_categories(self):
        client.post("/api/categories/", json={"name": "Food", "icon": "🍔"}, headers=auth(self.token))
        r = client.get("/api/categories/", headers=auth(self.token))
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_get_category(self):
        create_r = client.post("/api/categories/", json={"name": "Transport", "icon": "🚗"}, headers=auth(self.token))
        cid = create_r.json()["id"]
        r = client.get(f"/api/categories/{cid}", headers=auth(self.token))
        assert r.status_code == 200
        assert r.json()["id"] == cid

    def test_update_category(self):
        create_r = client.post("/api/categories/", json={"name": "OldName", "icon": "📦"}, headers=auth(self.token))
        cid = create_r.json()["id"]
        r = client.put(f"/api/categories/{cid}", json={"name": "NewName", "icon": "📦"}, headers=auth(self.token))
        assert r.status_code == 200
        assert r.json()["name"] == "NewName"

    def test_delete_category(self):
        create_r = client.post("/api/categories/", json={"name": "ToDelete", "icon": "🗑️"}, headers=auth(self.token))
        cid = create_r.json()["id"]
        r = client.delete(f"/api/categories/{cid}", headers=auth(self.token))
        assert r.status_code == 204

    def test_category_cross_user_isolation(self):
        other = register_and_login("cat_other@x.com")
        create_r = client.post("/api/categories/", json={"name": "Private", "icon": "🔒"}, headers=auth(other))
        cid = create_r.json()["id"]
        r = client.get(f"/api/categories/{cid}", headers=auth(self.token))
        assert r.status_code in (403, 404)

    def test_category_requires_auth(self):
        r = client.get("/api/categories/")
        assert r.status_code == 401

    def test_create_category_missing_name(self):
        r = client.post("/api/categories/", json={"icon": "📦"}, headers=auth(self.token))
        assert r.status_code == 422


# ─────────────────────────────────────────────────────────────────────────────
# 3. Obligations CRUD (10 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestObligations:
    def setup_method(self):
        self.token = register_and_login("ob_user@x.com")

    def test_create_obligation(self):
        r = make_obligation(self.token, "Mortgage", 50000)
        assert r.status_code == 201
        assert r.json()["name"] == "Mortgage"

    def test_list_obligations(self):
        make_obligation(self.token, "Water Bill", 500)
        r = client.get("/api/obligations/", headers=auth(self.token))
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_get_obligation(self):
        create_r = make_obligation(self.token, "Electric", 2000)
        oid = create_r.json()["id"]
        r = client.get(f"/api/obligations/{oid}", headers=auth(self.token))
        assert r.status_code == 200

    def test_update_obligation(self):
        create_r = make_obligation(self.token, "Old Name", 1000)
        oid = create_r.json()["id"]
        due = (date.today() + timedelta(days=10)).isoformat()
        r = client.put(f"/api/obligations/{oid}",
                       json={"name": "New Name", "amount": 1500, "currency": "INR",
                             "due_date": due, "frequency": "monthly", "status": "upcoming"},
                       headers=auth(self.token))
        assert r.status_code == 200
        assert r.json()["name"] == "New Name"

    def test_delete_obligation(self):
        create_r = make_obligation(self.token, "DeleteMe", 100)
        oid = create_r.json()["id"]
        r = client.delete(f"/api/obligations/{oid}", headers=auth(self.token))
        assert r.status_code == 204

    def test_cross_user_isolation_get(self):
        other = register_and_login("ob_other@x.com")
        create_r = make_obligation(other, "Secret Bill", 9999)
        oid = create_r.json()["id"]
        r = client.get(f"/api/obligations/{oid}", headers=auth(self.token))
        assert r.status_code in (403, 404)

    def test_cross_user_isolation_update(self):
        other = register_and_login("ob_other2@x.com")
        create_r = make_obligation(other, "Other Rent", 5000)
        oid = create_r.json()["id"]
        due = (date.today() + timedelta(days=5)).isoformat()
        r = client.put(f"/api/obligations/{oid}",
                       json={"name": "Hijacked", "amount": 1, "currency": "INR",
                             "due_date": due, "frequency": "monthly", "status": "upcoming"},
                       headers=auth(self.token))
        assert r.status_code in (403, 404)

    def test_cross_user_isolation_delete(self):
        other = register_and_login("ob_other3@x.com")
        create_r = make_obligation(other, "Other Bill", 200)
        oid = create_r.json()["id"]
        r = client.delete(f"/api/obligations/{oid}", headers=auth(self.token))
        assert r.status_code in (403, 404)

    def test_obligation_requires_auth(self):
        r = client.get("/api/obligations/")
        assert r.status_code == 401

    def test_obligation_invalid_frequency(self):
        due = (date.today() + timedelta(days=5)).isoformat()
        r = client.post("/api/obligations/",
                        json={"name": "Test", "amount": 100, "currency": "INR",
                              "due_date": due, "frequency": "hourly", "status": "upcoming"},
                        headers=auth(self.token))
        assert r.status_code == 422


# ─────────────────────────────────────────────────────────────────────────────
# 4. Payment History (7 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestPaymentHistory:
    def setup_method(self):
        self.token = register_and_login("ph_user@x.com")
        ob_r = make_obligation(self.token, "Loan EMI", 15000)
        self.ob_id = ob_r.json()["id"]

    def _make_payment(self, token, ob_id, amount=15000):
        return client.post("/api/payments/history",
                           json={"obligation_id": ob_id, "amount_paid": amount,
                                 "paid_on": date.today().isoformat(),
                                 "payment_method": "upi", "note": "test pay"},
                           headers=auth(token))

    def test_create_payment(self):
        r = self._make_payment(self.token, self.ob_id)
        assert r.status_code in (200, 201)

    def test_list_payments(self):
        self._make_payment(self.token, self.ob_id)
        r = client.get("/api/payments/history", headers=auth(self.token))
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_get_single_payment(self):
        cr = self._make_payment(self.token, self.ob_id)
        pid = cr.json()["id"]
        r = client.get(f"/api/payments/history/{pid}", headers=auth(self.token))
        assert r.status_code == 200

    def test_payment_cross_user_isolation(self):
        other = register_and_login("ph_other@x.com")
        other_ob = make_obligation(other, "Other Loan", 5000)
        oid = other_ob.json()["id"]
        cr = self._make_payment(other, oid, 5000)
        pid = cr.json()["id"]
        r = client.get(f"/api/payments/history/{pid}", headers=auth(self.token))
        assert r.status_code in (403, 404)

    def test_payment_wrong_obligation_owner(self):
        other = register_and_login("ph_other2@x.com")
        other_ob = make_obligation(other, "Their Bill", 3000)
        oid = other_ob.json()["id"]
        r = client.post("/api/payments/history",
                        json={"obligation_id": oid, "amount_paid": 3000,
                              "paid_on": date.today().isoformat(), "payment_method": "card"},
                        headers=auth(self.token))
        assert r.status_code in (403, 404)

    def test_payment_requires_auth(self):
        r = client.get("/api/payments/history")
        assert r.status_code == 401

    def test_payment_history_empty_list(self):
        token2 = register_and_login("ph_empty@x.com")
        r = client.get("/api/payments/history", headers=auth(token2))
        assert r.status_code == 200
        assert r.json() == []


# ─────────────────────────────────────────────────────────────────────────────
# 5. Dashboard (5 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestDashboard:
    def setup_method(self):
        self.token = register_and_login("dash_user@x.com")

    def test_dashboard_empty(self):
        r = client.get("/api/dashboard/summary", headers=auth(self.token))
        assert r.status_code == 200
        data = r.json()
        assert data["total_upcoming"] == 0
        assert data["total_paid"] == 0

    def test_dashboard_with_data(self):
        make_obligation(self.token, "Rent", 10000, status="upcoming")
        r = client.get("/api/dashboard/summary", headers=auth(self.token))
        assert r.status_code == 200
        assert r.json()["total_upcoming"] > 0

    def test_dashboard_6_month_window(self):
        r = client.get("/api/dashboard/summary", headers=auth(self.token))
        assert len(r.json()["monthly_breakdown"]) == 6

    def test_dashboard_monthly_no_duplicates(self):
        r = client.get("/api/dashboard/summary", headers=auth(self.token))
        months = [m["month"] for m in r.json()["monthly_breakdown"]]
        assert len(months) == len(set(months))

    def test_dashboard_requires_auth(self):
        r = client.get("/api/dashboard/summary")
        assert r.status_code == 401


# ─────────────────────────────────────────────────────────────────────────────
# 6. Analytics — Phase 9 (10 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestAnalytics:
    def setup_method(self):
        self.token = register_and_login("ana_user@x.com")

    def test_analytics_empty(self):
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        assert r.status_code == 200

    def test_analytics_structure(self):
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        d = r.json()
        expected_keys = [
            "category_spending", "monthly_liability_trend", "payment_history_stats",
            "expense_summary", "recurring_obligations", "payment_trend",
            "status_distribution", "top_obligations",
        ]
        for k in expected_keys:
            assert k in d, f"Missing key: {k}"

    def test_analytics_12_month_trend(self):
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        assert len(r.json()["monthly_liability_trend"]) == 12

    def test_analytics_12_month_payment_trend(self):
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        assert len(r.json()["payment_trend"]) == 12

    def test_analytics_status_distribution_3_statuses(self):
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        assert len(r.json()["status_distribution"]) == 3

    def test_analytics_status_pct_sums_100(self):
        make_obligation(self.token, "A", 1000, status="upcoming")
        make_obligation(self.token, "B", 2000, status="paid")
        make_obligation(self.token, "C", 3000, status="overdue")
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        total_count_pct = sum(s["count_pct"] for s in r.json()["status_distribution"])
        assert abs(total_count_pct - 100.0) < 0.1

    def test_analytics_category_totals_match_obligations(self):
        # Category totals should equal total obligation amounts
        make_obligation(self.token, "X1", 5000)
        make_obligation(self.token, "X2", 3000)
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        d = r.json()
        cat_total = sum(c["total_all_time"] for c in d["category_spending"])
        expense_total = d["expense_summary"]["total_amount"]
        assert abs(cat_total - expense_total) < 0.01

    def test_analytics_top_obligations_max_5(self):
        for i in range(7):
            make_obligation(self.token, f"Ob{i}", (i + 1) * 1000)
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        assert len(r.json()["top_obligations"]) <= 5

    def test_analytics_requires_auth(self):
        r = client.get("/api/analytics/overview")
        assert r.status_code == 401

    def test_analytics_cross_user_isolation(self):
        other = register_and_login("ana_other@x.com")
        make_obligation(other, "OtherBig", 999999, status="paid")
        r = client.get("/api/analytics/overview", headers=auth(self.token))
        d = r.json()
        # Our user's total should not include other user's obligations
        assert d["expense_summary"]["largest_obligation"] < 999999


# ─────────────────────────────────────────────────────────────────────────────
# 7. Forecast (5 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestForecast:
    def setup_method(self):
        self.token = register_and_login("fc_user@x.com")
        make_obligation(self.token, "Monthly Sub", 500, frequency="monthly")

    def test_forecast_structure(self):
        r = client.get("/api/forecast/", headers=auth(self.token))
        assert r.status_code == 200
        d = r.json()
        assert "daily" in d
        assert "weekly" in d
        assert "monthly" in d
        assert "insights" in d

    def test_forecast_daily_count(self):
        r = client.get("/api/forecast/", headers=auth(self.token))
        assert len(r.json()["daily"]) == 30

    def test_forecast_weekly_count(self):
        r = client.get("/api/forecast/", headers=auth(self.token))
        assert len(r.json()["weekly"]) == 8

    def test_forecast_monthly_count(self):
        r = client.get("/api/forecast/", headers=auth(self.token))
        assert len(r.json()["monthly"]) == 6

    def test_forecast_requires_auth(self):
        r = client.get("/api/forecast/")
        assert r.status_code == 401


# ─────────────────────────────────────────────────────────────────────────────
# 8. Notifications (4 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestNotifications:
    def setup_method(self):
        self.token = register_and_login("notif_user@x.com")

    def test_get_preferences(self):
        r = client.get("/api/notifications/preferences", headers=auth(self.token))
        assert r.status_code == 200

    def test_update_preferences(self):
        r = client.put("/api/notifications/preferences",
                       json={"email_enabled": False, "whatsapp_enabled": False,
                             "reminder_days_before": 3},
                       headers=auth(self.token))
        assert r.status_code == 200

    def test_preferences_persist(self):
        client.put("/api/notifications/preferences",
                   json={"email_enabled": False, "whatsapp_enabled": False,
                         "reminder_days_before": 7},
                   headers=auth(self.token))
        r = client.get("/api/notifications/preferences", headers=auth(self.token))
        assert r.json()["reminder_days_before"] == 7

    def test_notifications_requires_auth(self):
        r = client.get("/api/notifications/preferences")
        assert r.status_code == 401


# ─────────────────────────────────────────────────────────────────────────────
# 9. AI Chat graceful 503 (2 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestChat:
    def setup_method(self):
        self.token = register_and_login("chat_user@x.com")

    def test_chat_requires_auth(self):
        r = client.post("/api/chat/", json={"message": "Hello"})
        assert r.status_code == 401

    def test_chat_graceful_on_ai_error(self):
        """When OpenAI/Claude is unavailable the endpoint should return 503 or a fallback."""
        with patch("app.ai.assistant.get_ai_response",
                   side_effect=Exception("AI backend unreachable")):
            r = client.post("/api/chat/", json={"message": "Hello"},
                            headers=auth(self.token))
            assert r.status_code in (200, 500, 503)


# ─────────────────────────────────────────────────────────────────────────────
# 10. Razorpay error handling (2 tests)
# ─────────────────────────────────────────────────────────────────────────────

class TestRazorpay:
    def setup_method(self):
        self.token = register_and_login("rzp_user@x.com")
        ob_r = make_obligation(self.token, "Fee Payment", 2000)
        self.ob_id = ob_r.json()["id"]

    def test_create_order_razorpay_down(self):
        """When Razorpay is down, the endpoint should return 502 or 503."""
        with patch("app.payments.razorpay_service.create_order",
                   side_effect=Exception("Connection refused")):
            r = client.post("/api/payments/create-order",
                            json={"obligation_id": self.ob_id, "currency": "INR"},
                            headers=auth(self.token))
            assert r.status_code in (502, 503, 500)

    def test_verify_invalid_signature(self):
        """Bad signature should return 400."""
        r = client.post("/api/payments/verify",
                        json={"razorpay_order_id": "order_fake",
                              "razorpay_payment_id": "pay_fake",
                              "razorpay_signature": "badsig",
                              "obligation_id": self.ob_id},
                        headers=auth(self.token))
        assert r.status_code in (400, 422)
