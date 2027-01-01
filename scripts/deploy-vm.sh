#!/usr/bin/env bash
# Deploy/redeploy the ACF demo to the shared Oracle VM. See docs/deploy/vm-demo.md.
# Runs locally; needs ssh access and a logged-in infisical CLI. Never prints secret values.
set -euo pipefail
VM="${ACF_VM:?set ACF_VM=user@host (kept out of the public repo)}"
KEY="${ACF_VM_KEY:?set ACF_VM_KEY to the SSH key for the VM}"
# ACF_KEEP_VM_SECRETS=1 skips the Infisical refresh and deploys with the VM's existing secrets.env
# (for a release that adds no new keys while the Infisical CLI is logged out).
KEEP_SECRETS="${ACF_KEEP_VM_SECRETS:-0}"
if [ "$KEEP_SECRETS" = "1" ]; then PROJECT_ID=""; else PROJECT_ID="${INFISICAL_PROJECT_ID:?set INFISICAL_PROJECT_ID}"; fi
ENV_NAME="${INFISICAL_ENV:-prod}"
REMOTE=/home/opc/acf
REPO=gokul-227/cloud-ai-modernizer
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH=(ssh -i "$KEY" -o ConnectTimeout=15 "$VM")
COMPOSE="docker compose -p acf -f $REMOTE/repo/infra/compose/compose.vm.yml --env-file $REMOTE/secrets.env --env-file $REMOTE/public.env"

# Ship only committed code, and remember what is live (rollback-vm.sh and the staff console read it).
[ -z "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ] || { echo "uncommitted changes; commit first" >&2; exit 1; }
SHA=$(git -C "$ROOT" rev-parse HEAD)
# Ship only a commit whose GitHub CI run (api, web, e2e, terraform) passed. ACF_SKIP_CI_CHECK=1 overrides
# (an emergency fix while GitHub is down); say why in the release notes.
if [ "${ACF_SKIP_CI_CHECK:-0}" != "1" ]; then
  CI=$(gh run list -R "$REPO" -w CI --commit "$SHA" --json conclusion,status \
    -q '[.[] | select(.status == "completed")][0].conclusion' 2>/dev/null || true)
  [ "$CI" = "success" ] || { echo "CI has not passed for $SHA (got: ${CI:-no completed run}); push and wait, or ACF_SKIP_CI_CHECK=1" >&2; exit 1; }
fi

echo "==> sync repo"
"${SSH[@]}" "mkdir -p $REMOTE/repo && chmod 700 $REMOTE && touch $REMOTE/public.env"
rsync -az --delete -e "ssh -i $KEY" \
  --exclude '.git' --exclude '.env*' --exclude 'node_modules' --exclude '.venv' --exclude 'var' \
  --exclude '.next' --exclude 'out' --exclude '.claude' --exclude '__pycache__' \
  "$ROOT/" "$VM:$REMOTE/repo/"

echo "==> secrets (Infisical -> 0600 env file, merged, never dropping a key)"
# Infisical wins for every key it has; keys that exist only on the VM are kept (a missing key once
# emptied the tunnel token, 2026-12-24). The previous file is kept as secrets.env.prev. An empty
# export (logged-out CLI, wrong project) aborts instead of wiping the file.
if [ "$KEEP_SECRETS" = "1" ]; then
  echo "    ACF_KEEP_VM_SECRETS=1: keeping the VM's secrets.env"
else
  EXPORT=$(infisical export --projectId "$PROJECT_ID" --env "$ENV_NAME" --format dotenv 2>/dev/null \
    | grep -E '^(ACF_[A-Z0-9_]+|GROQ_API_KEY|CLOUDFLARE_ACCOUNT_ID)=' || true)
  [ "$(printf '%s\n' "$EXPORT" | grep -c '^ACF_')" -ge 5 ] || { echo "Infisical export looks empty; not touching secrets" >&2; exit 1; }
  printf '%s\n' "$EXPORT" | "${SSH[@]}" "umask 077 && cd $REMOTE && cat > secrets.env.infisical && cp -p secrets.env secrets.env.prev \
    && awk -F= 'NR==FNR { seen[\$1]=1; print; next } /^[A-Z0-9_]+=/ && !seen[\$1]' secrets.env.infisical secrets.env > secrets.env.new \
    && mv secrets.env.new secrets.env && rm -f secrets.env.infisical"
fi
"${SSH[@]}" "$COMPOSE config -q" || { echo "compose cannot resolve its variables; restore with: cp $REMOTE/secrets.env.prev $REMOTE/secrets.env" >&2; exit 1; }

echo "==> keep the running images as :previous (rollback target)"
"${SSH[@]}" "for i in acf-api acf-caddy; do docker image inspect \$i:local >/dev/null 2>&1 && docker tag \$i:local \$i:previous; done; true"

if [ "${ACF_BUILD_ON_VM:-0}" = "1" ]; then
  # Emergency only: a build takes most of the VM's two CPUs and slows all three live apps for minutes.
  echo "==> build on the VM (ACF_BUILD_ON_VM=1)"
  "${SSH[@]}" "nice -n 19 $COMPOSE build"
else
  echo "==> images built by CI for $SHA"
  RUN=$(gh run list -R "$REPO" -w CI --commit "$SHA" --branch main --json databaseId,conclusion,event \
    -q '[.[] | select(.conclusion == "success" and .event != "pull_request")][0].databaseId // empty')
  [ -n "$RUN" ] || { echo "no successful CI run on main for $SHA; ACF_BUILD_ON_VM=1 builds on the VM instead" >&2; exit 1; }
  IMAGES=$(mktemp -d); trap 'rm -rf "$IMAGES"' EXIT
  gh run download "$RUN" -R "$REPO" -n vm-images -D "$IMAGES"
  gzip -t "$IMAGES/images.tar.gz"
  "${SSH[@]}" "nice -n 19 docker load" < "$IMAGES/images.tar.gz"
fi

echo "==> encrypted off-site backup before migrations"
"${SSH[@]}" "sudo systemctl start acf-backup.service"

echo "==> migrate + start"
# Migrate while the old version still serves visitors; a failed migration leaves it running. Only then swap
# the app containers, so visitors see a restart instead of waiting for the migration.
"${SSH[@]}" "$COMPOSE up -d --no-build postgres redis && $COMPOSE up -d --no-build --no-deps --force-recreate migrate \
  && [ \"\$(docker wait acf-migrate)\" = 0 ]" || { echo "migration failed; the previous version is still live" >&2; exit 1; }
"${SSH[@]}" "$COMPOSE up -d --no-build --no-deps --remove-orphans api caddy cloudflared"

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
ok=0
for _ in $(seq 1 30); do curl -fsS "$URL/health/ready" >/dev/null 2>&1 && { ok=1; break; }; sleep 3; done
if [ "$ok" != 1 ]; then
  echo "==> health gate FAILED: rolling back to the previous images" >&2
  "${SSH[@]}" "for i in acf-api acf-caddy; do docker image inspect \$i:previous >/dev/null 2>&1 && docker tag \$i:previous \$i:local; done; $COMPOSE up -d --no-build --no-deps --force-recreate api caddy"
  echo "Rolled back. The database is NOT rolled back: if a migration ran, restore from the pre-deploy backup (docs/deploy/backups.md)." >&2
  exit 1
fi
"${SSH[@]}" "echo $SHA > $REMOTE/deployed.sha"
"$ROOT/scripts/purge-edge.sh"
echo "==> healthy, deployed $SHA"
