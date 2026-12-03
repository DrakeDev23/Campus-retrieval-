#!/bin/sh



set -eu
if [ "$#" -gt 0 ]; then

  python -m app.preflight
  exec "$@"
fi
python -m app.preflight
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  alembic upgrade head
fi


exec uvicorn app.main:app \
  --host 0.0.0.0 --port "${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-1}" \
  --proxy-headers --forwarded-allow-ips "${FORWARDED_ALLOW_IPS:-127.0.0.1}" \
  --no-access-log --no-server-header
