# Backups

Nightly at about 03:10 UTC, `acf-backup.timer` runs `scripts/backup/acf-backup.sh` on the VM
(installed to `/usr/local/lib/acf-backup/`; SELinux does not let systemd run scripts from home directories).

What it stores: a `pg_dump` (custom format) of the `acf` database and a tarball of the `acf-data` volume,
bundled and encrypted with AES-256 (openssl, PBKDF2), then copied to the off-site object-storage bucket
under the `acf/` prefix. The newest 14 archives are kept off-site, the newest 3 locally in `~/acf-backups`.
The script refuses to upload a dump that lists no table data.

Integrity (ASM-F-015): AES-256-CBC alone does not detect tampering, so each archive also gets
`<archive>.mac`, an HMAC-SHA256 of the encrypted file keyed from `BACKUP_PASSPHRASE` (PBKDF2 under a separate
label, so the MAC key is not the encryption key), next to the `.sha256`. Both are uploaded with the archive.
The bundle also carries `counts.tsv`: rows per table, read from the dump itself (`pg_restore --data-only`),
so a restore can be checked exactly even though the live database keeps changing.

Alerts: set `ACF_KUMA_PUSH_URL` (backup) and `ACF_KUMA_DRILL_PUSH_URL` (drill) in the backup env file to the
push URLs of two Uptime Kuma push monitors (heartbeat interval 26 h for the backup, 32 days for the drill).
Each run pushes `up` on success and `down` on failure; a run that never happens (timer stopped, VM down)
alerts through the missed heartbeat. Without the URLs nothing is pushed. Needs setup: the two monitors are not
created yet.

Credentials come from the root-only backup env file shared with the other products on the VM
(off-site bucket keys and `BACKUP_PASSPHRASE`, both from Infisical). Nothing is printed.

## Install or update

```bash
S=~/acf/repo/scripts/backup
sudo install -d /usr/local/lib/acf-backup
sudo install -m 0750 $S/acf-backup.sh $S/acf-restore-drill.sh $S/offsite.py $S/backup_tools.py /usr/local/lib/acf-backup/
sudo cp $S/acf-backup.{service,timer} $S/acf-restore-drill.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now acf-backup.timer acf-restore-drill.timer
```

## Monthly restore drill

`acf-restore-drill.timer` runs `acf-restore-drill.sh` on the 1st of each month at about 04:40 UTC, at idle
CPU and I/O priority (capped at half a core). It takes the newest local archive (or the newest off-site one),
then:

1. verifies the HMAC and SHA-256, and stops with exit 3 before decrypting if either fails;
2. restores the dump into a scratch database `acf_restore_drill` (never into `acf`) and checks the data tarball;
3. counts rows per table there with row security off and compares them with `counts.tsv`: any difference
   fails the drill (exit 1);
4. drops the scratch database and appends one line to `~/acf-backups/restore-drill.log`, for example
   `2027-01-01T04:52:10Z acf-20270101T031207Z.tar.enc result=ok tables=41 rows=18230`.

Run it by hand with `sudo systemctl start acf-restore-drill` and read the result with
`journalctl -u acf-restore-drill -n 20` or the log file. Archives made before the HMAC was added have no
`.mac` and are refused by the drill; they can still be restored by hand below.

## Restore

```bash
# 1. fetch (or use a local copy in ~/acf-backups)
sudo bash -c 'set -a; . /opt/rap/backup.env; ARCHIVE_PREFIX=acf/ $PYTHON /usr/local/lib/acf-backup/offsite.py fetch <name>.tar.enc /var/tmp'
# 2. check integrity (exit 1 = changed archive, missing .mac or a different passphrase); then decrypt and unpack
sudo bash -c 'set -a; . /opt/rap/backup.env; $PYTHON /usr/local/lib/acf-backup/backup_tools.py verify /var/tmp/<name>.tar.enc'
sudo bash -c 'set -a; . /opt/rap/backup.env; openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in /var/tmp/<name>.tar.enc' | tar -xf - -C /var/tmp/acf-restore
# 3. restore into a scratch database first and check it, then into acf with the API stopped
docker exec -i acf-postgres pg_restore -U acf_owner -d <target_db> --clean --if-exists --no-owner < /var/tmp/acf-restore/acf.dump
docker run --rm -v acf-data:/data -v /var/tmp/acf-restore:/in alpine:3.20 tar -C /data -xzf /in/acf-data.tgz
```

Verified 2026-12-24: first archive decrypted and listed 29 tables of data.

Drill checked 2026-12-27 against a throwaway Postgres 16: a restore with exact row counts (including a table
whose row-level security hides every row, and values with newlines and tabs) passed, and a wrong count failed
with exit 1. It has not run on the VM yet: install the units above first.
