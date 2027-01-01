#!/usr/bin/env bash
# Put the previous release's images back (kept as :previous by deploy-vm.sh) and restart api + caddy.
# Code only: the database is not rolled back. If the bad release ran a migration that the old code cannot
# use, restore the pre-deploy backup instead (docs/deploy/backups.md).
set -euo pipefail
VM="${ACF_VM:?set ACF_VM=user@host}"; KEY="${ACF_VM_KEY:?set ACF_VM_KEY}"
REMOTE=/home/opc/acf
COMPOSE="docker compose -p acf -f $REMOTE/repo/infra/compose/compose.vm.yml --env-file $REMOTE/secrets.env --env-file $REMOTE/public.env"
ssh -i "$KEY" -o ConnectTimeout=15 "$VM" "set -e
  for i in acf-api acf-caddy; do docker image inspect \$i:previous >/dev/null && docker tag \$i:previous \$i:local; done
  $COMPOSE up -d --no-build --no-deps --force-recreate api caddy
  echo rolled-back > $REMOTE/deployed.sha"
for _ in $(seq 1 30); do curl -fsS "${ACF_PUBLIC_DOMAIN:-https://ai-software-modernizer.com}/health/ready" >/dev/null && { "$(dirname "$0")/purge-edge.sh"; echo healthy; exit 0; }; sleep 3; done
echo "not healthy after rollback" >&2; exit 1
