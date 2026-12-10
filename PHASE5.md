# Phase 5 — Smart Notification System

## What was built

### Backend additions

| Path | Purpose |
|---|---|
| `app/models/user.py` | Extended with `phone_number`, `email_notifications`, `whatsapp_notifications`, `reminder_days` |
| `app/models/notification_log.py` | Deduplication + history table (unique on obligation/channel/trigger) |
| `app/notifications/email_sender.py` | SMTP email delivery (smtplib + STARTTLS, no SDK) |
| `app/notifications/whatsapp_sender.py` | Twilio WhatsApp delivery |
| `app/notifications/templates.py` | HTML + plain-text + WhatsApp message builder |
| `app/worker/celery_app.py` | Celery app with Redis broker + Beat schedule |
| `app/worker/tasks.py` | All Celery tasks (scan, dispatch, test, overdue) |
| `app/schemas/notification.py` | Pydantic schemas for prefs + logs |
| `app/api/routes/notifications.py` | REST API for preferences, logs, test, scan |

### Frontend additions

| Path | Purpose |
|---|---|
| `src/api/notifications.js` | API client for notification endpoints |
| `src/pages/NotificationsPage.jsx` | Full settings UI (channels, schedule, test, history) |
| `src/App.jsx` | Added `/notifications` route |
| `src/components/Navbar.jsx` | Added Notifications nav link |

---

## Architecture

```
Celery Beat (scheduler)
  │
  ├─ every hour  ─→ scan_and_send_reminders()
  │                  └─ for each user × obligation × reminder_day
  │                       └─ send_email_notification.delay()    [Redis queue]
  │                       └─ send_whatsapp_notification.delay() [Redis queue]
  │
  └─ every 24h   ─→ scan_overdue_obligations()
                     └─ at 1/3/7/14/30 days overdue
                          └─ same delivery tasks

Celery Worker (consumer)
  ├─ send_email_notification   → checks dedup → SMTP → log row
  └─ send_whatsapp_notification → checks dedup → Twilio → log row

Deduplication: PostgreSQL unique constraint on (obligation_id, channel, trigger_key)
```

---

## Setup Instructions

### 1. Redis

**Docker (recommended):**
```bash
docker-compose up -d redis
```

**Or install locally:**
```bash
# macOS
brew install redis && brew services start redis

# Ubuntu/Debian
sudo apt install redis-server && sudo systemctl start redis
```

Verify: `redis-cli ping` → `PONG`

### 2. Email credentials (Gmail)

1. Enable 2-Step Verification on your Google account
2. Go to **myaccount.google.com/apppasswords**
3. Create an App Password → copy the 16-character code
4. Add to `.env`:
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your@gmail.com
SMTP_PASSWORD=abcd efgh ijkl mnop    # 16-char app password (spaces OK)
EMAIL_FROM_NAME=FinPilot
EMAIL_FROM_ADDRESS=your@gmail.com
```

**Other providers:**
| Provider | SMTP_HOST | SMTP_PORT |
|---|---|---|
| Outlook/Hotmail | smtp.office365.com | 587 |
| Yahoo | smtp.mail.yahoo.com | 587 |
| SendGrid | smtp.sendgrid.net | 587 |
| Mailgun | smtp.mailgun.org | 587 |

### 3. WhatsApp credentials (Twilio)

1. Sign up at [twilio.com](https://twilio.com) (free trial available)
2. Go to **Console → Messaging → Try it Out → WhatsApp**
3. Follow the sandbox activation (send the join code via WhatsApp)
4. Copy Account SID and Auth Token from the Console dashboard
5. Add to `.env`:
```env
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your-auth-token
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
```

> **Production:** Get a Twilio-approved WhatsApp Business number and update `TWILIO_WHATSAPP_FROM`.

### 4. Start everything

```bash
cd finpilot/backend

# Terminal 1 — FastAPI
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000

# Terminal 2 — Celery Worker
celery -A app.worker.celery_app worker --loglevel=info --concurrency=2

# Terminal 3 — Celery Beat (scheduler)
celery -A app.worker.celery_app beat --loglevel=info

# Terminal 4 — Frontend
cd ../frontend && npm run dev
```

---

## How to Test

### Test 1 — Notification preferences UI
1. Navigate to **http://localhost:5173/notifications**
2. Toggle Email on, set reminder days to "7, 1, on due date"
3. Click **Save Preferences** → green success banner

### Test 2 — Send a test email
1. Ensure `SMTP_USER` and `SMTP_PASSWORD` are set in `.env`
2. On the Notifications page, pick an obligation and channel → **Send Test**
3. Check your inbox within ~30 seconds

### Test 3 — Send a test WhatsApp
1. Join the Twilio sandbox (send the join code from your phone)
2. Set your phone number in Notification Settings
3. Enable WhatsApp toggle → Save
4. Pick obligation → WhatsApp → **Send Test**

### Test 4 — Automated scan
1. With the Celery worker running, click **▶ Run Reminder Scan Now**
2. Check the Celery worker terminal for `[SCAN]` log lines
3. Refresh the Notifications page → log rows appear in "Notification History"

### Test 5 — Deduplication
1. Click **Send Test** twice for the same obligation
2. First send succeeds; the Celery task logs `already sent — skipping` on the second
3. Only one row in the history log

### Test 6 — Overdue alerts
1. Create an obligation with yesterday's date → mark as Overdue on the Payments page
2. Click **Run Reminder Scan Now** (triggers `scan_overdue_obligations`)
3. Worker fires an `overdue_1` notification
4. The same notification won't fire again tomorrow (dedup)

### Test 7 — Beat schedule (integration)
1. With `celery beat` running, wait up to an hour
2. Inspect the `notification_logs` table: `SELECT * FROM notification_logs ORDER BY sent_at DESC;`
3. Rows appear automatically without any manual API call

---

## API Reference (new endpoints)

All require `Authorization: Bearer <token>`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/notifications/preferences` | Get user's notification prefs |
| `PUT` | `/api/notifications/preferences` | Update prefs |
| `GET` | `/api/notifications/logs?limit=50` | Recent notification history |
| `POST` | `/api/notifications/test?obligation_id=1&channel=email` | Send test notification |
| `POST` | `/api/notifications/scan` | Manually trigger reminder scan |

### PUT /api/notifications/preferences body
```json
{
  "phone_number": "+919876543210",
  "email_notifications": true,
  "whatsapp_notifications": false,
  "reminder_days": "7,1,0"
}
```

---

## Notification Trigger Keys

| Key | When fired |
|---|---|
| `7d_before` | 7 days before due date |
| `1d_before` | 1 day before due date |
| `on_due` | On the due date itself |
| `overdue_1` | 1 day after due date |
| `overdue_3` | 3 days after due date |
| `overdue_7` | 7 days after due date |
| `overdue_14` | 14 days after due date |
| `overdue_30` | 30 days after due date |
| `test` | Manual test (no dedup) |

---

## Security Notes

- SMTP passwords and Twilio tokens live only in `.env` (never committed to git)
- Deduplication uses a PostgreSQL `UNIQUE` constraint — safe under concurrent workers
- Users can only manage their own notification preferences (JWT-scoped)
- Phone numbers are stored in E.164 format and validated on input
- WhatsApp messages go through Twilio's encrypted API
