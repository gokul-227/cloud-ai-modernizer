# Operations runbook — AI Software Modernizer

Everything runs on the shared VM as compose project `acf` (see vm-demo.md). Commands below use
`C="docker compose -p acf -f ~/acf/repo/infra/compose/compose.vm.yml --env-file ~/acf/secrets.env --env-file ~/acf/public.env"`.
Alerts: Uptime Kuma monitors "ASM web", "ASM API live", "ASM staff console" post to Slack #alerts-critical
(60 s checks, TLS expiry warnings). Secrets live in Infisical; never paste them into tickets or chat.
The API itself posts owner alerts (incidents, security, digests, backups, CI) to the `#portfolio-*`
channels: see [../integrations/ops-slack.md](../integrations/ops-slack.md). To silence them all at once set
`ACF_OPS_SLACK_ENABLED=false` in Infisical and redeploy; one noisy event can be switched off in the staff console
(`PUT /api/v1/staff/slack-events/{event}`).

| Symptom | First checks | Fix |
|---|---|---|
| **Site down** (web monitor red) | `$C ps`; `docker logs --tail 50 acf-cloudflared`; `docker logs --tail 50 acf-caddy` | Tunnel down: `$C up -d cloudflared`. Caddy down: `$C up -d caddy`. Whole VM down: Oracle console → reboot instance; all containers restart (`restart: unless-stopped`). |
| **API down / 502 on /api** | `curl -s localhost:18480/health/ready`; `$C logs --tail 100 api` | Crash loop after a release: `scripts/rollback-vm.sh`. Out of memory: `docker stats acf-api` (cap 768 MB); restart `$C restart api`. |
| **Database unavailable** | `$C ps postgres`; `docker logs --tail 50 acf-postgres`; `df -h /` | Disk full: prune old images (`docker image prune -f`), old local dumps in `~/acf-backups`. Corruption: restore latest backup (backups.md) into a scratch DB first, then swap. |
| **Sign-in failing** | Staff console → Integrations; `$C logs api | grep -i workos` | WorkOS outage: nothing to fix locally, post a status note. Wrong redirect URI after a domain change: register `https://ai-software-modernizer.com/login/` in WorkOS. Email codes need Redis: `$C ps redis`. |
| **AI reviews failing** | Staff console → AI usage / jobs; `$C logs api | grep -iE "provider|429|timeout"` | Customer's own key invalid/limited: the app shows the provider error to the customer; nothing to do. Trial fallback exhausted (Groq/Cloudflare free tier 429): set `ACF_TRIAL_AI_REVIEWS=0` in Infisical and redeploy to stop trial calls. |
| **Traffic spike / slow pages** | `docker stats --no-stream`; Cloudflare dashboard → Analytics | Static pages are served by Caddy (cheap). If the API saturates: per-client limits already apply; enable Cloudflare "Under Attack" mode for abusive traffic; see the capacity triggers (move ASM to its own VM first). |
| **Suspected security incident** | Staff console → Audit log; `$C logs api | grep -iE "denied|forbidden|429"` | Suspend the affected organization in the staff console; rotate the affected secret in Infisical and redeploy; take a backup before any cleanup; record what happened and when. |
| **Failed deployment** | deploy output: "health gate FAILED" means images were already rolled back | Fix forward on a branch. If a migration ran and old code fails, restore the pre-deploy backup (taken automatically just before migrations). |
| **Certificate / domain** | Kuma TLS-expiry alert; Cloudflare SSL/TLS page | Cloudflare terminates TLS (tunnel), so certificates renew automatically; check the zone is active and the tunnel hostname routes exist. |
| **Backup failed** | `sudo journalctl -u acf-backup.service -n 50` | Re-run `sudo systemctl start acf-backup.service`; usual causes: object-storage credentials rotated (update the root-only backup env file) or disk full. |

Routine: nightly backup 03:10 UTC (verify monthly with the restore steps in backups.md); dependency updates via
Dependabot; deploy only committed code with `scripts/deploy-vm.sh` (it refuses uncommitted changes).
