# VM demo deployment (shared Oracle VM)

Demo of ACF on a single Oracle VM (`opc@VM_HOST_REDACTED`, aarch64) that also runs other workloads.
Files: `infra/compose/compose.vm.yml`, `infra/compose/caddy.Dockerfile`, `infra/compose/Caddyfile`, `scripts/deploy-vm.sh`.

## Self-serve launch

The Compose default is demo mode. For public sign-up, set these values through the existing deployment configuration and secret store.

| Setting | Value |
| --- | --- |
| `ACF_AUTH_MODE` | `workos` |
| `ACF_PUBLIC_URL` | `https://ai-software-modernizer.com` (Compose supplies this as `ACF_PUBLIC_BASE_URL` and the CORS origin) |
| `ACF_WORKOS_CLIENT_ID` | Client ID for the WorkOS environment |
| `ACF_WORKOS_API_KEY` | Server-only secret in Infisical for the same environment |
| `ACF_TRIAL_AI_REVIEWS` | `3` by default. Set to `0` to disable trial AI for organizations without a provider. |

Apply revision 0016 through the usual approved migration process before switching sign-in. Keep the existing encryption key for customer providers. Enable email codes and Google, Microsoft and GitHub OAuth in WorkOS. Register exactly `https://ai-software-modernizer.com/login/` including the final slash. Keep query strings out of proxy logs. Never put the API key in web build variables.

Verify that the API receives the client address from a trusted proxy. Email sends require Redis and fail closed during outages. Limits are one send per email and ten per client address per minute. Test sign-up, repeat sign-in, session refresh, logout and an invitation before announcing availability. Live WorkOS is unverified.

## Shape
- Containers (all `acf-*`, project `acf`, network `acf-net`, volumes `acf-pgdata`, `acf-data`):
  `acf-postgres` (pgvector pg16), `acf-redis`, `acf-migrate` (one-shot `alembic upgrade head`), `acf-api`,
  `acf-caddy` (static Next.js export + `/api/*`, `/mcp`, `/health/*`, `/webhooks/*`, `/oidc/*` -> api),
  `acf-cloudflared` (named Cloudflare Tunnel `acf-vm` -> `http://acf-caddy:80`, serving https://ai-software-modernizer.com;
  token `ACF_TUNNEL_TOKEN`). Without a token, the `quick-tunnel` profile (`acf-cloudflared-quick`) gives a random trycloudflare.com URL.
- Caps: running total 1.25 CPU / ~1.7 GB (+0.2 CPU / 256 MB while migrate runs), `cpu_shares=128`,
  `oom_score_adj=900`, so RAP always wins. Only host port: `127.0.0.1:18480` (caddy).
- Live mode: `ACF_ENVIRONMENT=production`, `ACF_AUTH_MODE=demo` (passcode sign-in). Static analysis only.
- Secrets: Infisical project `INFISICAL_PROJECT_ID`, env `prod` -> `/home/opc/acf/secrets.env` (0600).
  Used: `ACF_OWNER_DB_PASSWORD`, `ACF_APP_DB_PASSWORD`, `ACF_DEMO_PASSCODE`, `ACF_DEV_TOKEN_SECRET`,
  `ACF_ENCRYPTION_KEY`, `ACF_STATE_SECRET`, `ACF_TUNNEL_TOKEN`, `ACF_CLOUDFLARE_AI_TOKEN`, `GROQ_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`.
  The public URL lives in `/home/opc/acf/public.env` (`ACF_PUBLIC_URL=...`).
- Error tracking (optional): `ACF_SENTRY_DSN` = DSN of an `ai-software-modernizer` project in the self-hosted
  GlitchTip (Infisical, same env). Unset -> the SDK is never started. Events carry only the exception type,
  a redacted/truncated message, stack frames without local variables, method + path, and request_id/org_id
  tags (no bodies, cookies, auth headers, query strings or user details). `ACF_RELEASE` may carry the commit.
- Product analytics (docs/analytics/EVENTS.md): first-party `product_events` (staff console → Growth, and
  Overview → Weekly funnel) always on. Optional `ACF_POSTHOG_KEY` (PostHog EU project key, Infisical)
  forwards the same events server-side after commit (fire-and-forget, `ACF_POSTHOG_TIMEOUT_SECONDS`, default
  2; no cookies, no replay, GeoIP off; nothing for DNT/GPC requests). Optional `ACF_ANALYTICS_ID_SALT`
  (random, Infisical) makes the person id an HMAC so PostHog can count returning people; unset -> no person
  profiles. Unset key -> no-op. Owner checklist: docs/analytics/POSTHOG_SETUP.md.
- Email (ASM-F-011): `ACF_EMAIL_PROVIDER=brevo` + `ACF_BREVO_API_KEY` (Brevo free tier), or `smtp` +
  `ACF_SMTP_HOST/USERNAME/PASSWORD` (STARTTLS, port 587). Sender `contact@ai-software-modernizer.com`: add
  the provider's SPF/DKIM records first. Default `none`: invitations stay copy-link only. Mails go through
  `email_outbox` (sender loop in the API, 5 attempts with backoff); address and body are cleared once sent.

## Deploy / redeploy
```bash
./scripts/deploy-vm.sh   # rsync repo, export secrets, load the images CI built for this commit, migrate, up, detect URL, restart api if URL changed
```
Needs local SSH (key in `$ACF_VM_KEY`) access and a logged-in `infisical` CLI. Nothing secret is printed.
The script refuses a commit whose GitHub CI run (api, web, e2e, terraform) has not passed;
`ACF_SKIP_CI_CHECK=1` overrides it for an emergency fix.
`ACF_KEEP_VM_SECRETS=1` skips the Infisical refresh and keeps the VM's `secrets.env` as it is (no
`INFISICAL_PROJECT_ID` needed): use it only for a release that adds no new keys.

Release safety (2026-12-24): the script refuses uncommitted changes, keeps the running images as
`acf-api:previous` / `acf-caddy:previous`, takes an encrypted off-site backup before migrations
(`acf-backup.service`), and rolls the images back automatically if `/health/ready` is not healthy within
90 s. The live commit is in `~/acf/deployed.sha`.

## Rollback
```bash
ACF_VM=opc@<vm> ACF_VM_KEY=<key> ./scripts/rollback-vm.sh   # previous images back, api + caddy restarted
```
Code only: the migration step is skipped on purpose, because the older image does not know the newer database
version and would refuse to start. Drill on 2027-01-01, across a release with a migration: back in 10 s,
forward again in 8 s, a few seconds of 502 during each switch. Repeat it after changing these scripts.
If the bad release ran a migration the old code cannot use, restore the pre-deploy backup
(docs/deploy/backups.md).

## Get the URL
```bash
ssh -i "$ACF_VM_KEY" opc@VM_HOST_REDACTED "cat ~/acf/public.env; docker logs acf-cloudflared 2>&1 | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1"
```
Production URL: https://ai-software-modernizer.com (DNS on Cloudflare, public hostnames routed in the `acf-vm` tunnel). The quick-tunnel URL (fallback only) changes whenever `acf-cloudflared-quick` restarts; rerun `scripts/deploy-vm.sh` to pick it up.
Passcode: `infisical secrets get ACF_DEMO_PASSCODE --projectId INFISICAL_PROJECT_ID --env prod --plain`.

## Operate
```bash
C="docker compose -p acf -f ~/acf/repo/infra/compose/compose.vm.yml --env-file ~/acf/secrets.env --env-file ~/acf/public.env"
$C ps; $C logs -f api; docker stats --no-stream $(docker ps -q --filter name=acf-)
```

## Review worker (optional, off by default)
Reviews run inside the API process unless the durable queue is switched on (ASM-F-004). To switch it on, set
`ACF_REVIEW_WORKER=true` in `public.env` and start with `--profile worker`; `acf-worker` (same image,
`python -m acf.worker`) then claims reviews from the `review_jobs` table, renews a lease while it works and hands
jobs back on shutdown, so a deploy no longer interrupts reviews. A worker that dies is replaced by the next one
after the lease (120 s); a review is given up after three interrupted attempts. Rollback: set it back to `false`
and drop the profile. The API does not pick up reviews still queued at that moment (they show as interrupted
after 30 minutes and can be started again), so switch off when the queue is empty. Keep the VM caps: lower the API's
`cpus`/`mem_limit` by the worker's share when enabling it.

## Tear down
```bash
ssh -i "$ACF_VM_KEY" opc@VM_HOST_REDACTED '
  C="docker compose -p acf -f ~/acf/repo/infra/compose/compose.vm.yml --env-file ~/acf/secrets.env --env-file ~/acf/public.env"
  $C down            # add -v to also delete acf-pgdata/acf-data
  docker image rm acf-api:local acf-caddy:local
  rm -rf ~/acf'
```
Never touch non-`acf-` containers, networks or volumes.

## Source archive retention

New uploads and imports inherit the organization setting at storage time. By default archives
are kept until someone deletes them. An organization can choose 7, 30 or 90 days in its settings. The daily task removes expired
archives and indexes, records a `source.archive_expired` audit event and preserves reports.
Existing unmarked archives stay untouched. Keep the legacy `ACF_ARCHIVE_RETENTION_DAYS` at zero
during rollout so older API processes do not expire archives independently.

From apps/api, `uv run python -m acf.domains.review.archive_retention --dry-run` counts all stored
archives older than 30 days if the default were applied retroactively. It makes no changes.

## Encryption key rotation

Stored connector and AI provider credentials are sealed with `ACF_ENCRYPTION_KEY`. To rotate:

1. Generate a new Fernet key in Infisical. Set it as `ACF_ENCRYPTION_KEY`, give it an id in
   `ACF_ENCRYPTION_KEY_ID` (for example `k2`), and move the previous key to `ACF_ENCRYPTION_OLD_KEYS` as `k1:<old key>`.
2. Redeploy. New values are written as `enc:v2:k2:...`; existing values stay readable through the old key.
3. Run `$C exec api python -m acf.reseal --dry-run` (with `$C` as above), then without `--dry-run`. It prints counts only
   and records a `secrets.resealed` audit event per organization.
4. When a run reports 0 to re-seal and 0 failed, remove `ACF_ENCRYPTION_OLD_KEYS` and redeploy.

Leaving `ACF_ENCRYPTION_KEY_ID` empty keeps the original `enc:v1` format, which older releases can read: keep it
empty until a rollback to a release before this change is no longer needed.

## Tunnel image

Both tunnel profiles pin [cloudflared 2026.12.2](https://github.com/cloudflare/cloudflared/releases/tag/2026.12.2)
by multi-platform digest. For updates, verify the release and the amd64 and arm64 manifests with
`docker buildx imagetools inspect cloudflare/cloudflared:2026.12.2` and update both references together.
