# FinPilot 🚀

**AI-Powered Financial Obligation Management Platform**

FinPilot is a full-stack web application that helps individuals and small businesses track, manage, and pay their financial obligations — with AI-assisted insights, automated reminders, and integrated payment processing.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Technology Stack](#technology-stack)
3. [Architecture](#architecture)
4. [Phase Summary](#phase-summary)
5. [Quick Start (Docker)](#quick-start-docker)
6. [Local Development Setup](#local-development-setup)
7. [Environment Configuration](#environment-configuration)
8. [Database Migrations](#database-migrations)
9. [API Documentation](#api-documentation)
10. [Testing](#testing)
11. [Deployment](#deployment)
12. [Security](#security)
13. [Limitations & Known Issues](#limitations--known-issues)

---

## Project Overview

FinPilot allows users to:

- **Register & authenticate** with JWT-secured accounts
- **Create and manage financial obligations** (bills, loans, EMIs) with categories, due dates, and recurrence rules
- **Receive automated reminders** via Email and WhatsApp (Twilio) through Celery background tasks
- **Chat with an AI financial assistant** powered by OpenAI GPT and LangChain
- **Forecast future cash flow** using time-series modelling (Phase 7)
- **Pay obligations online** via Razorpay with full webhook verification and payment history
- **View rich analytics** dashboards with charts and spending summaries

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite, Tailwind CSS 4, Recharts, Axios, React Router 7 |
| **Backend** | FastAPI 0.111, Python 3.11, Uvicorn |
| **Database** | PostgreSQL 15, SQLAlchemy 2, Alembic |
| **Task Queue** | Celery 5, Redis 7 (broker + result backend) |
| **AI** | OpenAI GPT-4o-mini, LangChain |
| **Payments** | Razorpay SDK (test + live mode) |
| **Notifications** | SMTP (Gmail), Twilio WhatsApp API |
| **Containerisation** | Docker, Docker Compose |
| **Web Server** | Nginx 1.25 (serves SPA + reverse proxies API) |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Browser / Client                      │
└──────────────────────────┬──────────────────────────────────┘
                           │ HTTP :80
┌──────────────────────────▼──────────────────────────────────┐
│                   Nginx (frontend container)                  │
│  • Serves React SPA (static files from /dist)                │
│  • Proxies /api/* → backend:8000                            │
└───────────┬──────────────────────────────────────────────────┘
            │ HTTP (internal Docker network)
┌───────────▼──────────────┐   ┌──────────────────────────────┐
│  FastAPI (backend)       │   │  Celery Worker               │
│  • REST API /api/*       │◄──│  • Email/WhatsApp reminders  │
│  • JWT auth              │   │  • Overdue obligation scans  │
│  • Business logic        │   └──────────────────────────────┘
│  • Razorpay webhooks     │   ┌──────────────────────────────┐
└───────┬──────────────────┘   │  Celery Beat (Scheduler)     │
        │                      │  • Hourly reminder scan      │
        │                      │  • Daily overdue scan        │
        │                      └──────────────────────────────┘
        │
┌───────▼───────────┐   ┌─────────────────────┐
│  PostgreSQL 15    │   │  Redis 7            │
│  • All app data   │   │  • Task broker      │
│  • Alembic mgmt   │   │  • Result backend   │
└───────────────────┘   └─────────────────────┘
```

External services:
- **OpenAI API** — AI financial assistant
- **Twilio** — WhatsApp notification delivery
- **Razorpay** — Payment gateway (order creation + webhook capture)

---

## Phase Summary

| Phase | Feature |
|-------|---------|
| 1 | User authentication (JWT, register/login) |
| 2 | Financial obligations CRUD |
| 3 | Dashboard summary & overview |
| 4 | Categories for obligations |
| 5 | Email + WhatsApp reminders via Celery |
| 6 | AI financial assistant (OpenAI + LangChain RAG) |
| 7 | Cash-flow forecasting engine |
| 8 | Razorpay payment integration with webhooks |
| 9 | Analytics dashboard with charts |
| 10 | Docker deployment, Alembic migrations, production config |

---

## Quick Start (Docker)

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) ≥ 24
- [Docker Compose](https://docs.docker.com/compose/) ≥ 2.20

### Steps

```bash
# 1. Clone / unzip the project
cd finpilot_phase10

# 2. Copy environment template and fill in your secrets
cp .env.example .env
# Edit .env — set SECRET_KEY, OPENAI_API_KEY, RAZORPAY keys, SMTP, Twilio, etc.

# 3. Build and start all services
docker compose up --build

# 4. Open your browser
#    Frontend:  http://localhost
#    API docs:  http://localhost:8000/docs  (development mode only)
```

To run in the background:

```bash
docker compose up --build -d
docker compose logs -f   # tail logs
```

To stop:

```bash
docker compose down          # keep volumes
docker compose down -v       # also delete database data
```

---

## Local Development Setup

Run the backend and frontend natively (no Docker required for development).

### Backend

```bash
cd backend

# Create and activate a virtual environment
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env — at minimum set DATABASE_URL and SECRET_KEY

# Start PostgreSQL and Redis (via Docker for convenience)
docker compose up db redis -d

# Apply database migrations
alembic upgrade head

# Start the API server
uvicorn app.main:app --reload --port 8000

# Start Celery worker (in a second terminal)
celery -A app.worker.celery_app.celery worker --loglevel=info

# Start Celery beat scheduler (in a third terminal)
celery -A app.worker.celery_app.celery beat --loglevel=info
```

### Frontend

```bash
cd frontend

# Install dependencies
npm install

# Start Vite dev server (proxies /api → localhost:8000)
npm run dev
# Open http://localhost:5173
```

---

## Environment Configuration

Copy `.env.example` to `.env` and configure each variable:

| Variable | Required | Description |
|----------|----------|-------------|
| `APP_ENV` | Yes | `development` or `production` |
| `SECRET_KEY` | Yes | JWT signing secret (generate: `python -c "import secrets; print(secrets.token_hex(32))"`) |
| `POSTGRES_USER` | Yes | PostgreSQL username |
| `POSTGRES_PASSWORD` | Yes | PostgreSQL password |
| `POSTGRES_DB` | Yes | PostgreSQL database name |
| `REDIS_URL` | Yes | Redis connection URL |
| `ALLOWED_ORIGINS` | Yes | Comma-separated CORS origins |
| `SMTP_USER` | Phase 5 | Gmail address for email notifications |
| `SMTP_PASSWORD` | Phase 5 | Gmail App Password (16 chars) |
| `TWILIO_ACCOUNT_SID` | Phase 5 | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Phase 5 | Twilio Auth Token |
| `OPENAI_API_KEY` | Phase 6 | OpenAI API key |
| `RAZORPAY_KEY_ID` | Phase 8 | Razorpay Key ID (`rzp_test_...`) |
| `RAZORPAY_KEY_SECRET` | Phase 8 | Razorpay Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | Phase 8 | Razorpay Webhook Secret |

> **Security:** Never commit `.env` to version control. The `.gitignore` already excludes it.

---

## Database Migrations

FinPilot uses **Alembic** for database schema management.

```bash
cd backend

# Apply all pending migrations
alembic upgrade head

# Check current migration state
alembic current

# Create a new migration (after changing models)
alembic revision --autogenerate -m "describe your change"

# Roll back one migration
alembic downgrade -1

# Roll back to base (empty database)
alembic downgrade base
```

In Docker, migrations run automatically via `entrypoint.sh` before the API starts.

---

## API Documentation

| URL | Description |
|-----|-------------|
| `GET /` | API welcome & version |
| `GET /api/health` | Health check (DB + Redis status) |
| `GET /docs` | Swagger UI (development only) |
| `GET /redoc` | ReDoc (development only) |

### Endpoint Groups

#### Auth — `/api/auth`
| Method | Path | Description |
|--------|------|-------------|
| POST | `/register` | Register a new user |
| POST | `/login` | Login (OAuth2 password flow) → JWT token |
| GET | `/me` | Get current user profile |

#### Obligations — `/api/obligations`
| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | List user's obligations (filterable) |
| POST | `/` | Create a new obligation |
| GET | `/{id}` | Get a single obligation |
| PUT | `/{id}` | Update an obligation |
| DELETE | `/{id}` | Delete an obligation |

#### Categories — `/api/categories`
| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | List categories |
| POST | `/` | Create category |
| DELETE | `/{id}` | Delete category |

#### Dashboard — `/api/dashboard`
| Method | Path | Description |
|--------|------|-------------|
| GET | `/summary` | Aggregated financial summary |

#### Notifications — `/api/notifications`
| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Notification history |
| POST | `/reminders` | Create a reminder |
| POST | `/test-email` | Send test email |
| POST | `/test-whatsapp` | Send test WhatsApp |

#### Chat — `/api/chat`
| Method | Path | Description |
|--------|------|-------------|
| POST | `/` | Send message to AI assistant |
| GET | `/history` | Retrieve chat history |

#### Forecast — `/api/forecast`
| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | 12-month cash-flow forecast |

#### Payments — `/api/payments`
| Method | Path | Description |
|--------|------|-------------|
| POST | `/create-order` | Create Razorpay order |
| POST | `/verify` | Verify payment signature |
| POST | `/webhook` | Razorpay webhook handler |
| GET | `/history` | Payment transaction history |

#### Analytics — `/api/analytics`
| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Spending analytics & breakdowns |

---

## Testing

### Unit & Integration Tests

```bash
cd backend

# Install test dependencies (already in requirements.txt)
pip install pytest pytest-asyncio httpx requests

# Run all tests
pytest tests/ -v

# Run only Phase 10 deployment tests
pytest tests/test_phase10_deployment.py -v

# Run with live services (set TEST_BASE_URL for Docker stack)
TEST_BASE_URL=http://localhost:8000 TEST_FRONTEND_URL=http://localhost \
    pytest tests/test_phase10_deployment.py -v
```

### End-to-End Verification

After `docker compose up --build`:

```bash
# 1. Health check
curl http://localhost/api/health

# 2. Register a user
curl -X POST http://localhost/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@example.com","password":"Demo1234!","full_name":"Demo User"}'

# 3. Login and get token
TOKEN=$(curl -s -X POST http://localhost/api/auth/login \
  -d "username=demo@example.com&password=Demo1234!" \
  -H "Content-Type: application/x-www-form-urlencoded" | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# 4. Create an obligation
curl -X POST http://localhost/api/obligations/ \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Electricity Bill","amount":1200,"due_date":"2025-12-31","currency":"INR"}'

# 5. Dashboard summary
curl http://localhost/api/dashboard/summary \
  -H "Authorization: Bearer $TOKEN"
```

---

## Deployment

### Cloud Deployment (Generic)

FinPilot can be deployed on any server that supports Docker:

**AWS EC2 / DigitalOcean Droplet / Azure VM:**

```bash
# On your server
git clone <your-repo> finpilot
cd finpilot
cp .env.example .env
# Edit .env with production values:
#   APP_ENV=production
#   SECRET_KEY=<strong secret>
#   POSTGRES_PASSWORD=<strong password>
#   ALLOWED_ORIGINS=https://yourdomain.com
#   + all API keys

docker compose up --build -d
```

**DNS & HTTPS (recommended for production):**

Add a reverse proxy (Nginx or Caddy) in front of port 80 to handle:
- Domain routing
- TLS/SSL termination (Let's Encrypt)
- HTTP → HTTPS redirects

Example Caddy config:
```
yourdomain.com {
    reverse_proxy localhost:80
}
```

### Checking Service Health

```bash
docker compose ps
docker compose logs backend   # backend logs
docker compose logs celery_worker
docker compose logs frontend
```

---

## Security

- **Secrets**: All credentials live in `.env` only — never in source code or Docker images
- **JWT**: Tokens are signed with `SECRET_KEY`; always use a strong random secret in production
- **Database**: PostgreSQL password is injected via environment variable; port is configurable
- **CORS**: Configurable per-environment via `ALLOWED_ORIGINS`
- **API Docs**: Swagger UI is disabled when `APP_ENV=production`
- **Razorpay Webhooks**: Signature is verified using HMAC-SHA256 before processing
- **Non-root container**: Backend runs as the `finpilot` system user, not root
- **Content Security Headers**: Nginx sets `X-Frame-Options`, `X-Content-Type-Options`, `X-XSS-Protection`

---

## Limitations & Known Issues

| Area | Limitation |
|------|-----------|
| AI Chat | Requires a valid `OPENAI_API_KEY`; returns 503 without it |
| WhatsApp | Twilio sandbox requires the recipient to opt-in first |
| Razorpay | Only INR currency is supported in test mode |
| Forecasting | Model accuracy depends on having several months of obligation history |
| Celery Beat | Runs as a separate container; in production use Redis Sentinel for HA |
| HTTPS | Docker Compose stack serves HTTP only — add a TLS proxy for production |
| File uploads | No file/attachment support in current version |

---

## Project Structure

```
finpilot_phase10/
├── .env.example              # Template — copy to .env
├── .gitignore
├── docker-compose.yml        # Orchestrates all 6 services
│
├── backend/
│   ├── Dockerfile            # Multi-stage Python image
│   ├── entrypoint.sh         # Waits for DB, runs migrations, starts API
│   ├── entrypoint_worker.sh  # Waits for Redis, starts Celery worker
│   ├── entrypoint_beat.sh    # Waits for Redis, starts Celery beat
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py
│   │   └── versions/
│   │       └── 0001_initial_schema.py
│   ├── requirements.txt
│   └── app/
│       ├── main.py           # FastAPI app factory
│       ├── core/
│       │   ├── config.py     # Settings (pydantic-settings)
│       │   ├── security.py   # JWT helpers
│       │   └── deps.py       # FastAPI dependencies
│       ├── db/session.py     # SQLAlchemy engine & session
│       ├── models/           # SQLAlchemy ORM models
│       ├── schemas/          # Pydantic request/response schemas
│       ├── crud/             # Database access layer
│       ├── api/routes/       # FastAPI route handlers
│       ├── worker/           # Celery app & tasks
│       ├── notifications/    # Email & WhatsApp senders
│       ├── payments/         # Razorpay service
│       ├── ai/               # LangChain assistant & retriever
│       └── forecasting/      # Cash-flow forecasting engine
│
└── frontend/
    ├── Dockerfile            # Multi-stage Node → Nginx image
    ├── nginx.conf            # SPA routing + API proxy
    ├── package.json
    └── src/
        ├── App.jsx
        ├── api/              # Axios API clients
        ├── components/       # Shared UI components
        ├── pages/            # Route-level page components
        ├── context/          # React Context (AuthContext)
        └── hooks/            # Custom hooks (useRazorpay)
```

---

*FinPilot — Capstone Project, Phase 10 Complete*
