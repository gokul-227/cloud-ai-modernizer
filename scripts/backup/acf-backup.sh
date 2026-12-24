#!/usr/bin/env bash
# Nightly encrypted backup of AI Software Modernizer on the shared VM.
# Dumps the acf database (pg_dump custom format, run inside acf-postgres) and the
# acf-data volume, encrypts the bundle with AES-256 (openssl, PBKDF2) and copies it
# to the off-site S3-compatible bucket under ARCHIVE_PREFIX (default "acf/"),
# keeping the newest ARCHIVE_KEEP there and LOCAL_KEEP locally.
#
# Env file (root-only, 0600): ACF_BACKUP_ENV, default /opt/rap/backup.env, which
# already holds ARCHIVE_S3_*, ARCHIVE_BUCKET, BACKUP_PASSPHRASE and PYTHON.
# Never prints credentials. Restore: see docs/deploy/backups.md.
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

docker exec acf-postgres pg_dump -U acf_owner -d acf --format=custom --no-owner --no-privileges > "$work/acf.dump"
# Sanity check: the dump must list tables, otherwise fail loudly.
tables="$(docker exec -i acf-postgres pg_restore --list < "$work/acf.dump" | grep -c "TABLE DATA" || true)"
[ "${tables:-0}" -gt 0 ] || { echo "dump has no table data" >&2; exit 1; }
docker run --rm -v acf-data:/data:ro alpine:3.20 tar -C /data -czf - . > "$work/acf-data.tgz"

tar -C "$work" -cf - acf.dump acf-data.tgz \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE \
  > "$OUT/acf-$stamp.tar.enc"
( cd "$OUT" && sha256sum "acf-$stamp.tar.enc" > "acf-$stamp.tar.enc.sha256" )

"$PYTHON" "$HERE/offsite.py" upload "$OUT/acf-$stamp.tar.enc"
"$PYTHON" "$HERE/offsite.py" prune
ls -1 "$OUT"/acf-*.tar.enc | sort | head -n "-$KEEP_LOCAL" | while read -r f; do rm -f "$f" "$f.sha256"; done
echo "acf backup ok $(du -h "$OUT/acf-$stamp.tar.enc" | cut -f1) acf-$stamp.tar.enc"
