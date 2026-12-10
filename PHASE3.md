# FinPilot — Phase 3: Authentication & Payment Management

## What was added in Phase 3

### Backend

| File | Purpose |
|------|---------|
| `app/core/security.py` | Password hashing (bcrypt) and JWT creation/verification |
| `app/core/deps.py` | `get_current_user` FastAPI dependency (validates Bearer token) |
| `app/schemas/auth.py` | `LoginRequest` and `TokenResponse` Pydantic models |
| `app/api/routes/auth.py` | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| `app/api/routes/obligations.py` | Rewritten — all routes now JWT-protected, uses `current_user.id` |
| `app/api/routes/categories.py` | Rewritten — all routes now JWT-protected, uses `current_user.id` |

### Frontend

| File | Purpose |
|------|---------|
| `src/api/axiosClient.js` | Central Axios instance — auto-attaches Bearer token |
| `src/api/auth.js` | `register()`, `login()`, `fetchMe()` |
| `src/api/obligations.js` | Full obligation CRUD + status patch |
| `src/api/categories.js` | Category CRUD |
| `src/context/AuthContext.jsx` | Global auth state (token + user), persisted in localStorage |
| `src/components/ProtectedRoute.jsx` | Redirects to `/login` when not authenticated |
| `src/components/Navbar.jsx` | Top nav with logout |
| `src/components/ObligationForm.jsx` | Reusable create/edit form |
| `src/pages/LoginPage.jsx` | Email + password login |
| `src/pages/RegisterPage.jsx` | Name + email + password registration |
| `src/pages/DashboardPage.jsx` | Summary stats + upcoming obligations |
| `src/pages/PaymentsPage.jsx` | Full CRUD: add / edit / delete / mark-paid + category management |

---

## Prerequisites

- Python 3.11+
- Node.js 18+
- PostgreSQL running locally

---

## Setup

### 1 — Clone / unzip and enter the project

```bash
cd finpilot
```

### 2 — Backend setup

```bash
cd backend

# Create a virtual environment
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
cp .env.example .env
# Edit .env — set your DATABASE_URL and a strong SECRET_KEY, e.g.:
#   DATABASE_URL=postgresql+psycopg2://finpilot:finpilot123@localhost:5432/finpilot_db
#   SECRET_KEY=change-me-to-a-long-random-string
```

### 3 — Create the database (PostgreSQL)

```sql
-- Run in psql as a superuser:
CREATE USER finpilot WITH PASSWORD 'finpilot123';
CREATE DATABASE finpilot_db OWNER finpilot;
```

### 4 — Start the backend

```bash
# From the backend/ directory with .venv active:
uvicorn app.main:app --reload --port 8000
```

Tables are created automatically on first start via SQLAlchemy.

### 5 — Frontend setup

```bash
cd ../frontend
npm install          # installs react-router-dom and other deps
npm run dev          # starts Vite dev server at http://localhost:5173
```

---

## How to use

1. Open **http://localhost:5173**
2. Click **Create one** to register a new account
3. After registration you are automatically logged in and redirected to the Dashboard
4. Navigate to **Payments** to add your first obligation

---

## API endpoints

### Auth (public — no token required)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/register` | Register a new user, returns JWT |
| POST | `/api/auth/login` | Login, returns JWT |
| GET  | `/api/auth/me` | Get current user profile (requires token) |

### Obligations (protected — `Authorization: Bearer <token>` required)

| Method | Path | Description |
|--------|------|-------------|
| GET    | `/api/obligations` | List all; add `?status=upcoming\|paid\|overdue` to filter |
| POST   | `/api/obligations` | Create a new obligation |
| GET    | `/api/obligations/{id}` | Get one |
| PUT    | `/api/obligations/{id}` | Update (any fields) |
| PATCH  | `/api/obligations/{id}/status` | Quick status update (`?new_status=paid`) |
| DELETE | `/api/obligations/{id}` | Delete permanently |

### Categories (protected)

| Method | Path | Description |
|--------|------|-------------|
| GET    | `/api/categories` | List user's categories |
| POST   | `/api/categories` | Create a category |
| PUT    | `/api/categories/{id}` | Update |
| DELETE | `/api/categories/{id}` | Delete (obligations become uncategorized) |

---

## Testing with curl

### Register

```bash
curl -s -X POST http://localhost:8000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Alice","email":"alice@example.com","password":"secret123"}' | python3 -m json.tool
```

Copy the `access_token` from the response and set it:

```bash
TOKEN="<paste your token here>"
```

### Login

```bash
curl -s -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"secret123"}' | python3 -m json.tool
```

### Get current user

```bash
curl -s http://localhost:8000/api/auth/me \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
```

### Add a category

```bash
curl -s -X POST http://localhost:8000/api/categories \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Home Loan","icon":"🏠","color":"#6366f1"}' | python3 -m json.tool
```

### Add an obligation (EMI)

```bash
curl -s -X POST http://localhost:8000/api/obligations \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Home Loan EMI",
    "amount": 25000,
    "currency": "INR",
    "due_date": "2026-11-05",
    "frequency": "monthly",
    "category_id": 1
  }' | python3 -m json.tool
```

### List obligations

```bash
curl -s http://localhost:8000/api/obligations \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool

# Filter by status:
curl -s "http://localhost:8000/api/obligations?status=upcoming" \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
```

### Mark an obligation as paid

```bash
curl -s -X PATCH "http://localhost:8000/api/obligations/1/status?new_status=paid" \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
```

### Update an obligation

```bash
curl -s -X PUT http://localhost:8000/api/obligations/1 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"amount": 26000, "due_date": "2026-12-05"}' | python3 -m json.tool
```

### Delete an obligation

```bash
curl -s -X DELETE http://localhost:8000/api/obligations/1 \
  -H "Authorization: Bearer $TOKEN"
# Returns 204 No Content on success
```

### Authorization test — try accessing another user's obligation

```bash
# Register a second user, get their token, then try to access user 1's obligation
# You should receive: {"detail": "Obligation not found"}
# The server never reveals that the resource exists for a different user.
```

---

## Interactive API docs

FastAPI auto-generates docs at:

- **http://localhost:8000/docs** — Swagger UI (click "Authorize" and enter `Bearer <token>`)
- **http://localhost:8000/redoc** — ReDoc

---

## Security notes

- Passwords are hashed with **bcrypt** (via passlib). Plain passwords are never stored.
- JWTs are signed with `HS256` using `SECRET_KEY`. Tokens expire after **24 hours**.
- All obligation and category routes verify the JWT and scope data to `current_user.id`, so users can never read or modify other users' records — even by guessing an ID.
- The login endpoint returns the same error message for wrong email or wrong password (prevents email enumeration).
