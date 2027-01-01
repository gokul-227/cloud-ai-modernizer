#!/usr/bin/env bash
# Monthly restore drill for AI Software Modernizer backups (ASM-F-015).
#
#   acf-restore-drill.sh [archive]   # default: newest local archive, else the newest off-site one
#
# 1. Verifies the archive's HMAC (.mac) and SHA-256 before decrypting: a changed, truncated or foreign
#    archive stops the drill with exit 3 and nothing is restored.
# 2. Decrypts, restores the dump into a scratch database (acf_restore_drill) in acf-postgres, never into acf,
#    and checks the acf-data tarball lists.
# 3. Counts rows per table in the scratch database (row security off, so nothing is hidden) and compares
#    them with counts.tsv, which the backup read from the dump itself. Any difference fails the drill.
# 4. Drops the scratch database, appends one line to $OUT/restore-drill.log and pushes the result to the
#    optional ACF_KUMA_DRILL_PUSH_URL. Runs at idle CPU and I/O priority (see the .service unit).
#
# Exit codes: 0 ok, 1 counts differ or restore failed, 3 integrity check failed. Never prints credentials.
set -euo pipefail
ENV_FILE="${ACF_BACKUP_ENV:-/opt/rap/backup.env}"
[ "${ACF_DRILL_NO_ENV:-}" = 1 ] || { set -a; . "$ENV_FILE"; set +a; }
export ARCHIVE_PREFIX="${ACF_ARCHIVE_PREFIX:-acf/}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${ACF_BACKUP_DIR:-/home/opc/acf-backups}"
PG="${ACF_PG_CONTAINER:-acf-postgres}"
DB=acf_restore_drill
: "${BACKUP_PASSPHRASE:?}" "${PYTHON:?}"
work="$(mktemp -d)"
LOG="$OUT/restore-drill.log"
archive="${1:-}"
result="FAILED"
detail=""

push() {
  [ -n "${ACF_KUMA_DRILL_PUSH_URL:-}" ] || return 0
  curl -fsS -o /dev/null --max-time 10 --get --data-urlencode "status=$1" --data-urlencode "msg=$2" \
    "$ACF_KUMA_DRILL_PUSH_URL" || echo "kuma push failed" >&2
}
finish() {
  code=$?
  [ -n "${restored:-}" ] && docker exec "$PG" dropdb -U acf_owner --if-exists "$DB" >/dev/null 2>&1 || true
  rm -rf "$work"
  mkdir -p "$OUT"
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $(basename "${archive:-none}") result=$result $detail" >> "$LOG"
  if [ "$result" = ok ]; then push up "restore drill ok $detail"; else
    push down "restore drill failed $detail"
    bash "$HERE/../ops/slack-notify.sh" incidents ":x: Restore drill failed: $detail" >/dev/null || true
  fi
  exit "$code"
}
trap finish EXIT

if [ -z "$archive" ]; then
  archive="$(ls -1 "$OUT"/acf-*.tar.enc 2>/dev/null | sort | tail -n 1 || true)"
  if [ -z "$archive" ]; then
    name="$("$PYTHON" "$HERE/offsite.py" latest)"
    "$PYTHON" "$HERE/offsite.py" fetch "$name" "$work/fetched" >/dev/null
    archive="$work/fetched/$name"
  fi
fi
[ -f "$archive" ] || { detail="archive not found"; echo "$detail" >&2; exit 3; }

if ! "$PYTHON" "$HERE/backup_tools.py" verify "$archive"; then
  detail="integrity check failed (HMAC)"; exit 3
fi
if [ -f "$archive.sha256" ]; then
  ( cd "$(dirname "$archive")" && sha256sum -c --status "$(basename "$archive").sha256" ) \
    || { detail="integrity check failed (sha256)"; echo "$detail" >&2; exit 3; }
fi

mkdir -p "$work/x"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$archive" | tar -xf - -C "$work/x"
for f in acf.dump acf-data.tgz counts.tsv; do
  [ -s "$work/x/$f" ] || { detail="bundle has no $f"; echo "$detail" >&2; exit 1; }
done
tar -tzf "$work/x/acf-data.tgz" > /dev/null

docker exec "$PG" dropdb -U acf_owner --if-exists "$DB"
docker exec "$PG" createdb -U acf_owner "$DB"
restored=1
docker exec -i "$PG" pg_restore -U acf_owner -d "$DB" --no-owner --no-privileges --exit-on-error < "$work/x/acf.dump"
"$PYTHON" "$HERE/backup_tools.py" count-sql < "$work/x/counts.tsv" \
  | docker exec -i "$PG" psql -U acf_owner -d "$DB" -X -q -At -F "$(printf '\t')" -v ON_ERROR_STOP=1 -f - \
  > "$work/restored.tsv"
if "$PYTHON" "$HERE/backup_tools.py" compare "$work/x/counts.tsv" "$work/restored.tsv"; then
  result=ok
fi
detail="tables=$(wc -l < "$work/x/counts.tsv" | tr -d ' ') rows=$(awk -F'\t' '{s+=$2} END {print s+0}' "$work/x/counts.tsv")"
[ "$result" = ok ] || exit 1
echo "restore drill ok $(basename "$archive") $detail"
