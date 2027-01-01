#!/usr/bin/env bash
# ASM-F-110: run the authenticated acceptance test against a real API and the static web export.
# Needs Postgres (pgvector) and Redis already running (CI services, or audit scripts locally) and:
#   ACF_OWNER_DB_PASSWORD, ACF_APP_DB_PASSWORD   throwaway per-run values, never real credentials
#   E2E_PG_PORT (55450), E2E_REDIS_PORT (56390), E2E_API_PORT (8100), E2E_WEB_PORT (3100)
# The API runs with ACF_ENVIRONMENT=test, the only setting that allows the development sign-in on a
# non-loopback base URL; no AI provider is configured, so reviews use the deterministic analyzers only.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WEB="$(dirname "$HERE")"
API="$(cd "$WEB/../api" && pwd)"
PG_PORT="${E2E_PG_PORT:-55450}" REDIS_PORT="${E2E_REDIS_PORT:-56390}"
API_PORT="${E2E_API_PORT:-8100}" WEB_PORT="${E2E_WEB_PORT:-3100}"
LOGS="${E2E_LOG_DIR:-$WEB/test-results}"
: "${ACF_OWNER_DB_PASSWORD:?}" "${ACF_APP_DB_PASSWORD:?}"
mkdir -p "$LOGS"
export ACF_ENVIRONMENT=test ACF_AUTH_MODE=dev ACF_OSV_ENABLED=false ACF_LOG_LEVEL=WARNING
export ACF_RATE_LIMIT_PER_MINUTE=100000 ACF_AUTH_RATE_LIMIT_PER_MINUTE=100000
export ACF_DATABASE_URL="postgresql+asyncpg://acf_app:${ACF_APP_DB_PASSWORD}@127.0.0.1:${PG_PORT}/acf"
export ACF_MIGRATION_DATABASE_URL="postgresql+asyncpg://acf_owner:${ACF_OWNER_DB_PASSWORD}@127.0.0.1:${PG_PORT}/acf"
export ACF_REDIS_URL="redis://127.0.0.1:${REDIS_PORT}/0"
export ACF_PUBLIC_BASE_URL="http://127.0.0.1:${WEB_PORT}"
export ACF_CORS_ORIGINS="[\"http://127.0.0.1:${WEB_PORT}\"]"
ACF_DATA_DIR="$(mktemp -d)"; export ACF_DATA_DIR
pids=()
cleanup() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; rm -rf "$ACF_DATA_DIR"; }
trap cleanup EXIT

(cd "$API" && uv run alembic upgrade head)
(cd "$API" && exec uv run uvicorn acf.main:app --host 127.0.0.1 --port "$API_PORT") > "$LOGS/api.log" 2>&1 &
pids+=($!)
for _ in $(seq 60); do curl -fs "http://127.0.0.1:${API_PORT}/health/ready" >/dev/null && break; sleep 1; done
curl -fs "http://127.0.0.1:${API_PORT}/health/ready" >/dev/null || { echo "API did not start"; tail -50 "$LOGS/api.log"; exit 1; }

if [ "${E2E_SKIP_BUILD:-}" != 1 ]; then
  (cd "$WEB" && NEXT_PUBLIC_API_URL="http://127.0.0.1:${API_PORT}" npm run build)
fi
E2E_API_ORIGIN="http://127.0.0.1:${API_PORT}" node "$HERE/serve.mjs" "$WEB/out" "$WEB_PORT" > "$LOGS/web.log" 2>&1 &
pids+=($!)
sleep 1
(cd "$WEB" && E2E_WEB_URL="http://127.0.0.1:${WEB_PORT}" npx playwright test "$@")
