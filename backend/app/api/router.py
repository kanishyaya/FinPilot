"""
app/api/router.py  — updated for Phase 15 (Budget Planner)

CHANGE: added two lines (marked # Phase 15)
  import budget
  api_router.include_router(budget.router)
"""
from fastapi import APIRouter
from app.api.routes import health, auth, users, categories, obligations, dashboard, notifications
from app.api.routes import chat        # Phase 6
from app.api.routes import forecast    # Phase 7
from app.api.routes import payments    # Phase 8
from app.api.routes import analytics   # Phase 9
from app.api.routes import health_score  # Phase 11
from app.api.routes import simulator     # Phase 11
from app.api.routes import debt          # Phase 12
from app.api.routes import goals         # Phase 13
from app.api.routes import gmail         # Gmail Integration
from app.api.routes import net_worth     # Phase 14
from app.api.routes import budget        # Phase 15 ← NEW

api_router = APIRouter()

# Public routes
api_router.include_router(health.router, tags=["Health"])
api_router.include_router(auth.router)

# Legacy user listing (Phase 1/2 compatibility)
api_router.include_router(users.router)

# Protected routes (require JWT)
api_router.include_router(categories.router)       # /api/categories
api_router.include_router(obligations.router)      # /api/obligations
api_router.include_router(dashboard.router)        # /api/dashboard
api_router.include_router(notifications.router)    # /api/notifications
api_router.include_router(chat.router)             # /api/chat          — Phase 6
api_router.include_router(forecast.router)         # /api/forecast      — Phase 7
api_router.include_router(payments.router)         # /api/payments      — Phase 8
api_router.include_router(analytics.router)        # /api/analytics     — Phase 9
api_router.include_router(health_score.router)     # /api/health-score  — Phase 11
api_router.include_router(simulator.router)        # /api/simulator     — Phase 11
api_router.include_router(debt.router)             # /api/debt          — Phase 12
api_router.include_router(goals.router)            # /api/goals         — Phase 13
api_router.include_router(gmail.router)            # /api/gmail         — Gmail Integration
api_router.include_router(net_worth.router)        # /api/net-worth     — Phase 14
api_router.include_router(budget.router)           # /api/budget        — Phase 15 ← NEW
