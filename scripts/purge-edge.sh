#!/usr/bin/env bash
# Empty Cloudflare's cache for the zone after a deploy or rollback, so no visitor keeps an old page
# whose build files are gone (docs/deploy/edge-cache.md). Optional: without ACF_CF_ZONE_ID and
# ACF_CF_PURGE_TOKEN (a token limited to "Zone > Cache Purge") it only says so. Never prints the token.
set -euo pipefail
if [ -z "${ACF_CF_ZONE_ID:-}" ] || [ -z "${ACF_CF_PURGE_TOKEN:-}" ]; then
  echo "==> edge cache not purged (ACF_CF_ZONE_ID / ACF_CF_PURGE_TOKEN not set); purge it in the Cloudflare dashboard" >&2
  exit 0
fi
printf 'header = "Authorization: Bearer %s"\n' "$ACF_CF_PURGE_TOKEN" \
  | curl -fsS -K - -X POST -H 'Content-Type: application/json' --data '{"purge_everything":true}' \
    "https://api.cloudflare.com/client/v4/zones/${ACF_CF_ZONE_ID}/purge_cache" >/dev/null \
  && echo "==> edge cache purged" \
  || { echo "==> edge cache purge FAILED; purge it in the Cloudflare dashboard" >&2; exit 0; }
