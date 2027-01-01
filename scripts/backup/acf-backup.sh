#!/usr/bin/env bash
# Nightly encrypted backup of AI Software Modernizer on the shared VM.
# Dumps the acf database (pg_dump custom format, run inside acf-postgres) and the
# acf-data volume, encrypts the bundle with AES-256 (openssl, PBKDF2) and copies it
# to the off-site S3-compatible bucket under ARCHIVE_PREFIX (default "acf/"),
# keeping the newest ARCHIVE_KEEP there and LOCAL_KEEP locally.
#
# Env file (root-only, 0600): ACF_BACKUP_ENV, default /opt/rap/backup.env, which
# already holds ARCHIVE_S3_*, ARCHIVE_BUCKET, BACKUP_PASSPHRASE and PYTHON. Optional
# ACF_KUMA_PUSH_URL: an Uptime Kuma push monitor that gets "up" after each good backup
# and "down" when this script fails (a missed night alerts through the heartbeat timeout).
# Each archive gets a .sha256 and an HMAC (.mac, tamper detection, ASM-F-015), and the
# bundle carries counts.tsv: rows per table read from the dump itself, which the monthly
# restore drill (acf-restore-drill.sh) compares against.
# Never prints credentials or the push URL. Restore: see docs/deploy/backups.md.
set -euo pipefail
ENV_FILE="${ACF_BACKUP_ENV:-/opt/rap/backup.env}"
set -a; . "$ENV_FILE"; set +a
export ARCHIVE_PREFIX="${ACF_ARCHIVE_PREFIX:-acf/}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${ACF_BACKUP_DIR:-/home/opc/acf-backups}"
KEEP_LOCAL="${ACF_LOCAL_KEEP:-3}"
: "${BACKUP_PASSPHRASE:?}" "${PYTHON:?}" "${ARCHIVE_BUCKET:?}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
mkdir -p "$OUT"

push() {  # push <up|down> <message>; silent no-op when no push monitor is configured
  [ -n "${ACF_KUMA_PUSH_URL:-}" ] || return 0
  curl -fsS -o /dev/null --max-time 10 --get --data-urlencode "status=$1" --data-urlencode "msg=$2" \
    "$ACF_KUMA_PUSH_URL" || echo "kuma push failed" >&2
}
trap 'push down "acf backup failed"; bash "$HERE/../ops/slack-notify.sh" incidents ":x: Nightly backup failed (see journal on the VM)" >/dev/null' ERR

# With privileges: the app signs in as acf_app, and the grants must come back with the tables.
docker exec acf-postgres pg_dump -U acf_owner -d acf --format=custom --no-owner > "$work/acf.dump"
# Sanity check: the dump must list tables, otherwise fail loudly.
tables="$(docker exec -i acf-postgres pg_restore --list < "$work/acf.dump" | grep -c "TABLE DATA" || true)"
[ "${tables:-0}" -gt 0 ] || { echo "dump has no table data" >&2; exit 1; }
docker exec -i acf-postgres pg_restore --data-only -f - < "$work/acf.dump" \
  | "$PYTHON" "$HERE/backup_tools.py" counts > "$work/counts.tsv"
[ -s "$work/counts.tsv" ] || { echo "could not count rows in the dump" >&2; exit 1; }
docker run --rm -v acf-data:/data:ro alpine:3.20 tar -C /data -czf - . > "$work/acf-data.tgz"

tar -C "$work" -cf - acf.dump acf-data.tgz counts.tsv \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE \
  > "$OUT/acf-$stamp.tar.enc"
( cd "$OUT" && sha256sum "acf-$stamp.tar.enc" > "acf-$stamp.tar.enc.sha256" )
"$PYTHON" "$HERE/backup_tools.py" mac "$OUT/acf-$stamp.tar.enc"

"$PYTHON" "$HERE/offsite.py" upload "$OUT/acf-$stamp.tar.enc"
"$PYTHON" "$HERE/offsite.py" prune
ls -1 "$OUT"/acf-*.tar.enc | sort | head -n "-$KEEP_LOCAL" | while read -r f; do rm -f "$f" "$f.sha256" "$f.mac"; done
rows="$(awk -F'\t' '{s+=$2} END {print s+0}' "$work/counts.tsv")"
echo "acf backup ok $(du -h "$OUT/acf-$stamp.tar.enc" | cut -f1) acf-$stamp.tar.enc tables=$(wc -l < "$work/counts.tsv" | tr -d ' ') rows=$rows"
push up "acf backup ok"
