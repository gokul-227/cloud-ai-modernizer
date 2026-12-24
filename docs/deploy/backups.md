# Backups

Nightly at about 03:10 UTC, `acf-backup.timer` runs `scripts/backup/acf-backup.sh` on the VM
(installed to `/usr/local/lib/acf-backup/`; SELinux does not let systemd run scripts from home directories).

What it stores: a `pg_dump` (custom format) of the `acf` database and a tarball of the `acf-data` volume,
bundled and encrypted with AES-256 (openssl, PBKDF2), then copied to the off-site object-storage bucket
under the `acf/` prefix. The newest 14 archives are kept off-site, the newest 3 locally in `~/acf-backups`.
The script refuses to upload a dump that lists no table data.

Credentials come from the root-only backup env file shared with the other products on the VM
(off-site bucket keys and `BACKUP_PASSPHRASE`, both from Infisical). Nothing is printed.

## Install or update

```bash
S=~/acf/repo/scripts/backup
sudo install -d /usr/local/lib/acf-backup
sudo install -m 0750 $S/acf-backup.sh $S/offsite.py /usr/local/lib/acf-backup/
sudo cp $S/acf-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now acf-backup.timer
```

## Restore

```bash
# 1. fetch (or use a local copy in ~/acf-backups)
sudo bash -c 'set -a; . /opt/rap/backup.env; ARCHIVE_PREFIX=acf/ $PYTHON /usr/local/lib/acf-backup/offsite.py fetch acf/<name>.tar.enc /var/tmp'
# 2. decrypt and unpack
sudo bash -c 'set -a; . /opt/rap/backup.env; openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in /var/tmp/<name>.tar.enc' | tar -xf - -C /var/tmp/acf-restore
# 3. restore into a scratch database first and check it, then into acf with the API stopped
docker exec -i acf-postgres pg_restore -U acf_owner -d <target_db> --clean --if-exists --no-owner < /var/tmp/acf-restore/acf.dump
docker run --rm -v acf-data:/data -v /var/tmp/acf-restore:/in alpine:3.20 tar -C /data -xzf /in/acf-data.tgz
```

Verified 2026-12-24: first archive decrypted and listed 29 tables of data.
