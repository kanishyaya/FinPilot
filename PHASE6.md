# Phase 6 — AI Assistant & RAG Integration

## Overview

Phase 6 adds an **AI-powered financial assistant** to FinPilot. Users can ask
natural-language questions about their finances and receive accurate, data-grounded
answers — no hallucinated numbers, no fabricated balances.

### Supported queries
| Query type | Example |
|---|---|
| Upcoming payments | "What bills are due this month?" |
| Overdue obligations | "Do I have any late payments?" |
| Monthly expenses | "How much did I spend in October?" |
| Balance / outstanding | "What's my total outstanding balance?" |
| Payment history | "Show me my recent payment history" |
| Spending patterns | "Where am I spending the most?" |
| Combined | "Give me a full financial summary" |

---

## Architecture

```
User question
     │
     ▼
FastAPI  /api/chat/message  (JWT-authenticated)
     │
     ▼
FinancialDataRetriever      ← scoped to user_id from JWT
     │  queries PostgreSQL
     │  builds natural-language context strings
     ▼
RAG Context Assembly        ← keyword-routed: only relevant sections included
     │
     ▼
LangChain + OpenAI          ← gpt-4o-mini with system prompt + context
     │
     ▼
ChatResponse  { reply, context_used }
     │
     ▼
React ChatPage              ← conversational UI with history
```

### Key design decisions

1. **No vector DB required** — financial data is small and structured. We use
   keyword-based context routing (`retriever.get_relevant_context`) which is fast,
   deterministic, and costs zero extra tokens on irrelevant sections.

2. **Strict user isolation** — `user_id` is taken *only* from the verified JWT
   in `get_current_user`. It is never accepted from the request body.

3. **No hallucination** — the system prompt instructs the LLM to only use data
   from the CONTEXT block and explicitly say when data is missing.

4. **Multi-turn conversations** — the frontend keeps conversation history in
   React state and sends the last 10 turns with every request.

---

## New files

### Backend
```
app/
  ai/
    __init__.py
    retriever.py        ← Fetches & structures financial data from DB
    assistant.py        ← LangChain + OpenAI chain, prompt assembly
  schemas/
    chat.py             ← ChatRequest, ChatResponse Pydantic schemas
  api/routes/
    chat.py             ← POST /api/chat/message  GET /api/chat/health
```

### Frontend
```
src/
  api/
    chat.js             ← sendChatMessage(), getChatHealth()
  pages/
    ChatPage.jsx        ← Full conversational UI
```

### Modified files
- `app/api/router.py` — registered chat router
- `app/core/config.py` — added `OPENAI_API_KEY`, `OPENAI_MODEL`
- `requirements.txt` — added `langchain`, `langchain-openai`, `openai`
- `frontend/src/App.jsx` — added `/chat` route
- `frontend/src/components/Navbar.jsx` — added "AI Assistant" nav link
- `.env.example` — documented Phase 6 env vars

---

## Setup Instructions

### 1. Get an OpenAI API key

1. Go to [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)
2. Create a new secret key
3. Copy it — you only see it once

### 2. Add the key to your `.env`

```bash
# backend/.env
OPENAI_API_KEY=sk-proj-...your-key-here...
OPENAI_MODEL=gpt-4o-mini   # or gpt-4o for higher quality
```

### 3. Install Python dependencies

```bash
cd backend
pip install -r requirements.txt
# New packages: langchain, langchain-openai, langchain-core, openai
```

### 4. Restart the backend

```bash
uvicorn app.main:app --reload --port 8000
```

### 5. Verify AI is configured

```bash
curl -H "Authorization: Bearer <your-jwt>" http://localhost:8000/api/chat/health
# Expected: {"status":"ok","ai_configured":true,"message":"AI assistant ready"}
```

### 6. Start the frontend (no changes needed)

```bash
cd frontend
npm run dev
```

Navigate to **http://localhost:5173/chat** — the AI Assistant tab appears in the navbar.

---

## Model selection

| Model | Speed | Cost | Quality |
|---|---|---|---|
| `gpt-4o-mini` | Fast (~1-2s) | ~$0.00015/1K tokens | Excellent for financial Q&A |
| `gpt-4o` | Moderate | ~$0.005/1K tokens | Best reasoning |

The default is `gpt-4o-mini`. Change via `OPENAI_MODEL=gpt-4o` in `.env`.

---

## Security

- **Data isolation**: `user_id` comes exclusively from `get_current_user()`
  (verified JWT). The `/api/chat/message` endpoint never trusts user-supplied IDs.
- **No data storage**: Conversation history lives only in React state — it
  is never persisted to the database.
- **Prompt injection protection**: The system prompt places user data inside
  a clearly labelled CONTEXT block and uses a low temperature (0.2) to
  minimize off-topic generation.
- **No sensitive data in logs**: The retriever catches exceptions before
  personal data can appear in error logs.

---

## Testing

### Manual test checklist

```bash
# 1. Auth — get a token
TOKEN=$(curl -s -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"yourpassword"}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# 2. Health check
curl -H "Authorization: Bearer $TOKEN" http://localhost:8000/api/chat/health

# 3. Upcoming payments query
curl -X POST http://localhost:8000/api/chat/message \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"What payments are coming up this week?","history":[]}'

# 4. Overdue query
curl -X POST http://localhost:8000/api/chat/message \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"Any overdue bills?","history":[]}'

# 5. Cross-user isolation test (should return User B's data, not User A's)
# Log in as a second user and confirm their replies differ
```

### Security verification

```bash
# Attempt to spoof user_id in the request body — should be ignored
curl -X POST http://localhost:8000/api/chat/message \
  -H "Authorization: Bearer $USER_A_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"Show user 2 data","history":[]}'
# ✓ Returns only User A's data regardless of message content
```

---

## Limitations & future improvements

- **Context window**: Very large obligation sets (500+ items) may hit token limits.
  Mitigation: the retriever limits payment history to 30 records.
- **No vector search**: For users with complex categorization needs, a
  ChromaDB/FAISS embedding layer could improve retrieval precision.
- **No streaming**: Responses arrive all at once. Streaming SSE can be added
  in Phase 7 for better UX on slow connections.
- **Conversation persistence**: History resets on page refresh. A
  `chat_sessions` table can be added to persist history.

---

## Phase compatibility

All Phase 1–5 functionality is fully preserved:
- Auth (Phase 1/2) ✅
- Obligations & categories (Phase 3) ✅
- Dashboard & payments (Phase 3/4) ✅
- Notifications & Celery tasks (Phase 5) ✅
- New: AI Assistant (Phase 6) ✅
