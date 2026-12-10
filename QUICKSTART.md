# FinPilot — Quick Start Guide (Windows + Docker)

## Prerequisites
- [Docker Desktop for Windows](https://www.docker.com/products/docker-desktop/) with WSL2 enabled
- [VS Code](https://code.visualstudio.com/)

---

## Step 1 — Open in VS Code
Extract the zip, open PowerShell inside the folder and run:
```powershell
code .
```

---

## Step 2 — Configure your API keys (optional)
Open `.env` in VS Code. The app works out of the box, but for AI features fill in:

```env
OPENAI_API_KEY=sk-...        # For AI Chat (get from platform.openai.com)
GEMINI_API_KEY=...           # For Bill Extraction (get from aistudio.google.com)
```

Everything else is pre-configured for local development.

---

## Step 3 — Start the app
```powershell
docker compose up --build
```

First run takes 5–10 minutes. When you see `nginx/1.25` in the logs, open:

```
http://localhost:3000
```

---

## Useful Commands

| Task | Command |
|------|---------|
| Start (after first build) | `docker compose up` |
| Start in background | `docker compose up -d` |
| Stop | `docker compose down` |
| Full reset (wipes database) | `docker compose down -v` |
| Rebuild after code changes | `docker compose up --build` |
| View logs | `docker compose logs -f` |
| View backend logs only | `docker compose logs -f backend` |

---

## Troubleshooting

### Port conflicts
If you get a port conflict error, stop the conflicting container:
```powershell
docker ps                          # find the container using the port
docker stop <container_name>       # stop it
docker compose up                  # retry
```

### Database reset
If the backend keeps crashing on startup:
```powershell
docker compose down -v
docker compose up --build
```

---

## Services & Ports

| Service | Port |
|---------|------|
| Frontend (React) | http://localhost:3000 |
| Backend API | internal only (proxied via Nginx) |
| PostgreSQL | 5432 |
| Redis | 6379 |

