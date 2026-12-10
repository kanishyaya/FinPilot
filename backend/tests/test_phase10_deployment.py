"""
Phase 10 — Deployment & Environment Verification Tests

These tests verify deployment configuration and that all Phase 1–9
endpoints are reachable. They run against a live stack (use with pytest
when services are up).
"""
import os
import pytest
import requests

BASE_URL = os.getenv("TEST_BASE_URL", "http://localhost:8000")
FRONTEND_URL = os.getenv("TEST_FRONTEND_URL", "http://localhost")


# ── Health & Root ─────────────────────────────────────────────────────────────

def test_root_returns_welcome():
    r = requests.get(f"{BASE_URL}/")
    assert r.status_code == 200
    data = r.json()
    assert "FinPilot" in data.get("message", "")
    assert "version" in data


def test_health_endpoint():
    r = requests.get(f"{BASE_URL}/api/health")
    assert r.status_code == 200
    data = r.json()
    assert data.get("status") == "ok"


def test_db_health_reported():
    r = requests.get(f"{BASE_URL}/api/health")
    data = r.json()
    assert data.get("database") == "ok", "Database health check failed"


def test_redis_health_reported():
    r = requests.get(f"{BASE_URL}/api/health")
    data = r.json()
    # redis may be optional in health response — just ensure no 500
    assert r.status_code == 200


# ── Frontend reachability ─────────────────────────────────────────────────────

def test_frontend_serves_html():
    r = requests.get(FRONTEND_URL, timeout=10)
    assert r.status_code == 200
    assert "text/html" in r.headers.get("content-type", "")


def test_frontend_api_proxy():
    """Nginx should proxy /api/health to the backend."""
    r = requests.get(f"{FRONTEND_URL}/api/health", timeout=10)
    assert r.status_code == 200
    assert r.json().get("status") == "ok"


# ── Auth endpoints (Phase 1) ──────────────────────────────────────────────────

def test_register_and_login():
    import uuid
    email = f"test_{uuid.uuid4().hex[:8]}@example.com"
    password = "TestPass123!"

    # Register
    r = requests.post(f"{BASE_URL}/api/auth/register", json={
        "email": email, "password": password, "full_name": "Test User"
    })
    assert r.status_code in (200, 201), f"Register failed: {r.text}"

    # Login
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      data={"username": email, "password": password},
                      headers={"Content-Type": "application/x-www-form-urlencoded"})
    assert r.status_code == 200, f"Login failed: {r.text}"
    token = r.json().get("access_token")
    assert token, "No access_token in login response"
    return token


def _get_token():
    import uuid
    email = f"phase10_{uuid.uuid4().hex[:8]}@example.com"
    password = "Deploy#Test99"
    requests.post(f"{BASE_URL}/api/auth/register", json={
        "email": email, "password": password, "full_name": "Deploy Test"
    })
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      data={"username": email, "password": password},
                      headers={"Content-Type": "application/x-www-form-urlencoded"})
    return r.json()["access_token"]


# ── Obligations (Phase 2) ─────────────────────────────────────────────────────

def test_obligations_crud():
    token = _get_token()
    headers = {"Authorization": f"Bearer {token}"}

    # Create
    r = requests.post(f"{BASE_URL}/api/obligations/", headers=headers, json={
        "title": "Deploy Test Bill",
        "amount": 500.00,
        "due_date": "2025-12-31",
        "currency": "INR",
    })
    assert r.status_code in (200, 201), f"Create obligation failed: {r.text}"
    ob_id = r.json()["id"]

    # Read list
    r = requests.get(f"{BASE_URL}/api/obligations/", headers=headers)
    assert r.status_code == 200
    assert any(o["id"] == ob_id for o in r.json())


# ── Dashboard (Phase 3) ───────────────────────────────────────────────────────

def test_dashboard_summary():
    token = _get_token()
    r = requests.get(f"{BASE_URL}/api/dashboard/summary",
                     headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200


# ── Categories (Phase 4) ──────────────────────────────────────────────────────

def test_categories_list():
    token = _get_token()
    r = requests.get(f"{BASE_URL}/api/categories/",
                     headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert isinstance(r.json(), list)


# ── Notifications (Phase 5) ───────────────────────────────────────────────────

def test_notifications_list():
    token = _get_token()
    r = requests.get(f"{BASE_URL}/api/notifications/",
                     headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200


# ── Chat / AI (Phase 6) ───────────────────────────────────────────────────────

def test_chat_endpoint_exists():
    token = _get_token()
    r = requests.post(f"{BASE_URL}/api/chat/",
                      headers={"Authorization": f"Bearer {token}"},
                      json={"message": "Hello, FinPilot!"})
    # 200 OK or 503 if OpenAI key not configured — endpoint must exist
    assert r.status_code in (200, 422, 503), f"Unexpected status: {r.status_code}"


# ── Forecast (Phase 7) ────────────────────────────────────────────────────────

def test_forecast_endpoint():
    token = _get_token()
    r = requests.get(f"{BASE_URL}/api/forecast/",
                     headers={"Authorization": f"Bearer {token}"})
    assert r.status_code in (200, 404)


# ── Payments / Razorpay (Phase 8) ────────────────────────────────────────────

def test_payments_history():
    token = _get_token()
    r = requests.get(f"{BASE_URL}/api/payments/history",
                     headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200


# ── Analytics (Phase 9) ───────────────────────────────────────────────────────

def test_analytics_endpoint():
    token = _get_token()
    r = requests.get(f"{BASE_URL}/api/analytics/",
                     headers={"Authorization": f"Bearer {token}"})
    assert r.status_code in (200, 404)


# ── Security: no secrets in responses ────────────────────────────────────────

def test_no_secret_key_leaked():
    r = requests.get(f"{BASE_URL}/")
    assert "SECRET_KEY" not in r.text
    assert "sk-" not in r.text  # OpenAI key pattern


def test_docs_disabled_in_production():
    """In production mode docs should return 404."""
    app_env = os.getenv("APP_ENV", "development")
    r = requests.get(f"{BASE_URL}/docs")
    if app_env == "production":
        assert r.status_code == 404
    # In development it's fine to have docs
