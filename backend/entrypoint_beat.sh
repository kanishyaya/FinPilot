#!/bin/bash
set -e

echo "⏳  Waiting for Redis..."
until python -c "
import redis, os, sys
r = redis.from_url(os.environ.get('REDIS_URL', 'redis://redis:6379/0'))
r.ping()
" 2>/dev/null; do
  echo "  Redis not ready, sleeping 2s..."
  sleep 2
done
echo "✅  Redis is up."

echo "🚀  Starting Celery beat scheduler..."
exec celery -A app.worker.celery_app.celery beat --loglevel=info "$@"
