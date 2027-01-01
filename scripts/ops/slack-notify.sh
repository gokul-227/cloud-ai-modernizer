#!/usr/bin/env bash
# Owner alert from a shell script (backups, restore drill, CI) to the internal Slack workspace:
#   scripts/ops/slack-notify.sh incidents "text"     channel: incidents | deployments | security | growth | support
# Reads ACF_OPS_SLACK_BOT_TOKEN and ACF_OPS_SLACK_CHANNEL_<CHANNEL> from the environment. Quiet no-op when either is
# unset, when ACF_OPS_SLACK_ENABLED is false or ACF_OPS_SLACK_DRY_RUN is true. Never fails the caller and never
# prints the token or Slack's reply.
set -u
shopt -s nocasematch
channel="${1:-}"; text="${2:-}"
if [[ ! ${ACF_OPS_SLACK_ENABLED-true} =~ ^(true|yes|on|1)$ || ! ${ACF_OPS_SLACK_DRY_RUN-false} =~ ^(false|no|off|0)$ ]]; then
  echo "slack-notify: suppressed"; exit 0
fi
var="ACF_OPS_SLACK_CHANNEL_$(printf '%s' "$channel" | tr '[:lower:]' '[:upper:]')"
target="${!var:-}"
if [ -z "${ACF_OPS_SLACK_BOT_TOKEN:-}" ] || [ -z "$target" ] || [ -z "$text" ]; then
  echo "slack-notify: not configured, skipped"; exit 0
fi
payload=$(python3 -c 'import json,sys; print(json.dumps({"channel": sys.argv[1], "text": "ASM: " + sys.argv[2][:3000], "unfurl_links": False}))' "$target" "$text")
res=$(curl -sS --max-time 15 -X POST https://slack.com/api/chat.postMessage \
  -H "Authorization: Bearer ${ACF_OPS_SLACK_BOT_TOKEN}" -H "Content-Type: application/json; charset=utf-8" \
  --data "$payload" 2>/dev/null || true)
case "$res" in *'"ok":true'*) echo "slack-notify: posted" ;; *) echo "slack-notify: not posted" ;; esac
exit 0
