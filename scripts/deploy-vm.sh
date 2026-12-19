#!/usr/bin/env bash
# Deploy/redeploy the ACF demo to the shared Oracle VM. See docs/deploy/vm-demo.md.
# Runs locally; needs ssh access and a logged-in infisical CLI. Never prints secret values.
set -euo pipefail
VM="${ACF_VM:?set ACF_VM=user@host (kept out of the public repo)}"
KEY="${ACF_VM_KEY:?set ACF_VM_KEY to the SSH key for the VM}"
PROJECT_ID="${INFISICAL_PROJECT_ID:?set INFISICAL_PROJECT_ID}"
ENV_NAME="${INFISICAL_ENV:-prod}"
REMOTE=/home/opc/acf
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH=(ssh -i "$KEY" -o ConnectTimeout=15 "$VM")
COMPOSE="docker compose -p acf -f $REMOTE/repo/infra/compose/compose.vm.yml --env-file $REMOTE/secrets.env --env-file $REMOTE/public.env"

echo "==> sync repo"
"${SSH[@]}" "mkdir -p $REMOTE/repo && chmod 700 $REMOTE && touch $REMOTE/public.env"
rsync -az --delete -e "ssh -i $KEY" \
  --exclude '.git' --exclude '.env*' --exclude 'node_modules' --exclude '.venv' --exclude 'var' \
  --exclude '.next' --exclude 'out' --exclude '.claude' --exclude '__pycache__' \
  "$ROOT/" "$VM:$REMOTE/repo/"

echo "==> secrets (Infisical -> 0600 env file)"
infisical export --projectId "$PROJECT_ID" --env "$ENV_NAME" --format dotenv 2>/dev/null \
  | grep -E '^(ACF_[A-Z0-9_]+|GROQ_API_KEY|CLOUDFLARE_ACCOUNT_ID)=' \
  | "${SSH[@]}" "umask 077 && cat > $REMOTE/secrets.env.new && mv $REMOTE/secrets.env.new $REMOTE/secrets.env"

echo "==> build (arm64, low priority)"
"${SSH[@]}" "nice -n 19 $COMPOSE build"

echo "==> migrate + start"
"${SSH[@]}" "$COMPOSE up -d --remove-orphans"

echo "==> public URL"
# Named tunnel (ACF_TUNNEL_TOKEN in Infisical): fixed domain. Without a token: quick tunnel, random URL.
PUBLIC_DOMAIN="${ACF_PUBLIC_DOMAIN:-https://ai-software-modernizer.com}"
if "${SSH[@]}" "grep -q '^ACF_TUNNEL_TOKEN=.' $REMOTE/secrets.env"; then
  URL="$PUBLIC_DOMAIN"
else
  "${SSH[@]}" "$COMPOSE --profile quick-tunnel up -d cloudflared-quick"
  URL=""
  for _ in $(seq 1 30); do
    URL=$("${SSH[@]}" "docker logs acf-cloudflared-quick 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1" || true)
    [ -n "$URL" ] && break; sleep 2
  done
  [ -n "$URL" ] || { echo "no tunnel URL found"; exit 1; }
fi
CURRENT=$("${SSH[@]}" "grep -oE 'https://.*' $REMOTE/public.env || true")
if [ "$URL" != "$CURRENT" ]; then
  "${SSH[@]}" "echo ACF_PUBLIC_URL=$URL > $REMOTE/public.env && $COMPOSE up -d --no-deps api"
fi
echo "==> $URL"
for _ in $(seq 1 30); do curl -fsS "$URL/health/ready" && echo && break; sleep 3; done
