# FinPilot — Phase 8: Payment Gateway Integration

## Overview

Phase 8 integrates **Razorpay** (Test Mode) to allow authenticated users to
pay their financial obligations via UPI, cards, net banking, or wallets.

---

## Architecture

```
Frontend                        Backend (FastAPI)                 Razorpay API
────────                        ────────────────                  ────────────
Pay Now button
  │
  ├─POST /api/payments/create-order ──────────────────────────► Create Order
  │                                ◄─── { order_id, key_id } ───
  │
  ├─ Open Razorpay Checkout (JS SDK)
  │     user pays in modal
  │     Razorpay returns { order_id, payment_id, signature }
  │
  ├─POST /api/payments/verify ─────────────────────────────────  (no call)
  │   HMAC-SHA256 checked server-side
  │   DB updated: PaymentHistory → success, Obligation → paid
  │
  └─ Payment Result Modal shown
                                                            Razorpay Webhook
                                 POST /api/payments/webhook ◄───────────────
                                   HMAC verified, idempotent DB update
```

---

## New Files

### Backend
| File | Purpose |
|------|---------|
| `app/payments/__init__.py` | Package marker |
| `app/payments/razorpay_service.py` | SDK wrapper: create_order, verify_payment_signature, verify_webhook_signature |
| `app/models/razorpay_order.py` | Tracks pending/paid/failed Razorpay orders |
| `app/crud/razorpay_payment.py` | DB helpers: create_pending_order, mark_success, mark_failed, list |
| `app/api/routes/payments.py` | 5 endpoints: create-order, verify, webhook, history, history/{id} |

### Frontend
| File | Purpose |
|------|---------|
| `src/api/payments.js` | Axios wrappers for all 4 payment API calls |
| `src/hooks/useRazorpay.js` | Loads checkout.js on-demand, orchestrates full checkout flow |
| `src/components/PaymentResultModal.jsx` | Success / failed result modal |
| `src/components/TransactionHistoryPanel.jsx` | Slide-in panel listing all transaction records |

### Modified Files
| File | Change |
|------|--------|
| `app/models/payment_history.py` | Added Razorpay columns + PaymentStatusEnum |
| `app/models/__init__.py` | Registered RazorpayOrder |
| `app/schemas/payment_history.py` | Added CreateOrderRequest/Response, VerifyPaymentRequest/Response |
| `app/core/config.py` | Added RAZORPAY_KEY_ID, KEY_SECRET, WEBHOOK_SECRET |
| `app/api/router.py` | Registered payments router |
| `backend/requirements.txt` | Added razorpay==1.4.2 |
| `backend/.env.example` | Documented new env vars |
| `frontend/src/pages/PaymentsPage.jsx` | Added Pay Now, Transaction History |

---

## Setup Instructions

### 1. Get Razorpay Test Credentials

1. Sign up at **https://dashboard.razorpay.com**
2. Navigate to **Settings → API Keys**
3. Click **Generate Test Key** (make sure you're in Test Mode — toggle top-left)
4. Copy:
   - **Key ID** → starts with `rzp_test_`
   - **Key Secret** → shown only once; copy it now

### 2. Configure Webhook Secret

1. In Razorpay Dashboard → **Settings → Webhooks → Add New Webhook**
2. URL: `http://<your-server>/api/payments/webhook`
3. Select events: **payment.captured**, **payment.failed**
4. Generate a **Webhook Secret** and copy it

### 3. Add to `.env`

```env
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxxxxxxxx
RAZORPAY_KEY_SECRET=your_razorpay_test_secret_key
RAZORPAY_WEBHOOK_SECRET=your_razorpay_webhook_secret
```

### 4. Install backend dependency

```bash
pip install razorpay==1.4.2
# or
pip install -r requirements.txt
```

### 5. Apply DB migrations

The two new tables (`razorpay_orders`, updated `payment_history`) are created
automatically by SQLAlchemy's `create_all` on server startup.  No Alembic
migration is required for a fresh database.

For an **existing** database run:
```bash
alembic revision --autogenerate -m "phase8_razorpay"
alembic upgrade head
```

---

## Testing

### Test Card Numbers (Razorpay Test Mode)

| Scenario | Card Number | Expiry | CVV |
|----------|-------------|--------|-----|
| Successful payment | 4111 1111 1111 1111 | Any future date | Any 3 digits |
| Failed payment | 4000 0000 0000 0002 | Any future date | Any 3 digits |

### Test UPI ID
- **Success:** `success@razorpay`
- **Failure:** `failure@razorpay`

### Manual test flow

1. Start backend: `uvicorn app.main:app --reload`
2. Start frontend: `npm run dev`
3. Log in → go to **Payments** page
4. Create an obligation (status = upcoming)
5. Click **💳 Pay Now**
6. Razorpay modal opens → use test card `4111 1111 1111 1111`
7. On success the result modal shows ✓ + transaction ID
8. Obligation status changes to **paid**
9. Click **📋 Transactions** to see the record

### Test Failed Payment

1. Click Pay Now → use card `4000 0000 0000 0002`
2. Result modal shows ✗ with failure message
3. Obligation status stays **upcoming** / **overdue**
4. Transaction record shows status = **failed**

### Test Webhook (local)

Use [ngrok](https://ngrok.com/) or [localtunnel](https://localtunnel.me/) to expose localhost:

```bash
ngrok http 8000
# Copy the https URL → set as webhook URL in Razorpay Dashboard
# e.g. https://abc123.ngrok.io/api/payments/webhook
```

Razorpay will send `payment.captured` events automatically after a successful payment.

---

## Security Notes

- **Secret key never leaves the backend** — only `KEY_ID` (public) is sent to the frontend.
- **Payment is marked successful ONLY after HMAC-SHA256 signature verification passes.**
- **Webhook endpoint verifies `X-Razorpay-Signature`** before processing any event.
- **Ownership check** — users can only pay their own obligations; orders are user-scoped.
- **Idempotency** — duplicate webhook calls are safely ignored (`status == "paid"` guard).
