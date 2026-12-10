#!/bin/bash
set -e

echo "⏳  Waiting for PostgreSQL..."
until python -c "
import psycopg2, os, sys
try:
    psycopg2.connect(os.environ['DATABASE_URL'].replace('postgresql+psycopg2://', 'postgresql://'))
    sys.exit(0)
except Exception as e:
    sys.exit(1)
" 2>/dev/null; do
  echo "  DB not ready, sleeping 2s..."
  sleep 2
done
echo "✅  PostgreSQL is up."

echo "⏳  Running Alembic migrations..."
alembic upgrade head
echo "✅  Migrations complete."

echo "🚀  Starting FastAPI..."
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 "$@"
