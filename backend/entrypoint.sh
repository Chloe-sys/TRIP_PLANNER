#!/usr/bin/env sh
set -e

# Wait for Postgres
if [ -n "$DATABASE_URL" ]; then
  echo "Waiting for Postgres..."
  until python - <<'PY'
import sys, os, time
import psycopg2
import urllib.parse as up

url = os.environ.get('DATABASE_URL')
if not url:
    sys.exit(0)
up.uses_netloc.append("postgres")
try:
    conn = psycopg2.connect(url)
    conn.close()
except Exception as e:
    sys.exit(1)
PY
  do
    >&2 echo "Postgres is unavailable - sleeping"
    sleep 1
  done
  echo "Postgres is up"
fi

# Run migrations and start server
python manage.py migrate --noinput
python manage.py collectstatic --noinput || true

# Start server
HOST=0.0.0.0
PORT=${PORT:-8000}
if [ "${GUNICORN}" = "1" ]; then
  echo "Starting gunicorn on ${HOST}:${PORT}"
  exec gunicorn server.wsgi:application --bind ${HOST}:${PORT} --workers 2 --threads 4 --timeout 120
else
  echo "Starting Django dev server on ${HOST}:${PORT}"
  exec python manage.py runserver ${HOST}:${PORT}
fi
