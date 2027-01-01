# Owner alerts in Slack (internal workspace)

This is the platform owner's own alerting, separate from the customer Slack app in
[slack.md](slack.md). It posts to the portfolio's existing Slack workspace with one bot token.

Code: `apps/api/src/acf/domains/ops/notifier.py` (the one notifier), `ops/producers.py` (hooks,
queue and AI checks, digests), migration `0028_ops_slack` (policies, staff devices, run claims),
`scripts/ops/slack-notify.sh` (shell scripts and CI).

## Setup

1. In the existing workspace's internal Slack app, add the bot scope `chat:write` and install it.
   Invite the bot to the five channels below.
2. Put in Infisical (names only here; never commit values):

| Name | What |
|---|---|
| `ACF_OPS_SLACK_BOT_TOKEN` | bot token (secret) |
| `ACF_OPS_SLACK_CHANNEL_INCIDENTS` | channel id of `#portfolio-incidents` |
| `ACF_OPS_SLACK_CHANNEL_DEPLOYMENTS` | channel id of `#portfolio-deployments` |
| `ACF_OPS_SLACK_CHANNEL_SECURITY` | channel id of `#portfolio-security` |
| `ACF_OPS_SLACK_CHANNEL_GROWTH` | channel id of `#portfolio-growth` |
| `ACF_OPS_SLACK_CHANNEL_SUPPORT` | channel id of `#portfolio-support` |
| `ACF_OPS_SLACK_ENABLED` | kill switch, default `true`; `false` stops every owner post (API, scripts, CI) |
| `ACF_OPS_SLACK_DRY_RUN` | `true` logs instead of posting (tests and rehearsals) |

For CI, add `ACF_OPS_SLACK_BOT_TOKEN` as a repository secret and `ACF_OPS_SLACK_CHANNEL_DEPLOYMENTS`
(and optionally `ACF_OPS_SLACK_ENABLED`) as repository variables. Without them the step is skipped.

Thresholds (settings, overridable per event by staff): `ACF_OPS_AUTH_FAILURE_BURST` (30 rejected
tokens in 10 minutes), `ACF_OPS_AI_FAILURE_BURST` (5 in 10 minutes), `ACF_OPS_REVIEW_FAILURE_BURST`
(5 in 10 minutes), `ACF_OPS_QUEUE_BACKLOG` (20 jobs) and `ACF_OPS_QUEUE_BACKLOG_MINUTES` (30),
`ACF_OPS_AI_SPEND_PERCENT` (80 % of `ACF_OPS_AI_DAILY_PLATFORM_TOKENS`), `ACF_OPS_ORG_MILESTONE_STEP`
(every 25 organizations), `ACF_OPS_SLACK_DEDUP_SECONDS` (900), `ACF_OPS_SLACK_MAX_PER_MINUTE` (20 per channel).

## Events

| Event | Channel | When |
|---|---|---|
| `health.degraded` | incidents | readiness check cannot reach the database |
| `errors.burst` | incidents | failed reviews reach the burst threshold |
| `queue.backlog`, `queue.dead` | incidents | jobs waiting past the threshold; jobs that gave up in the last hour |
| `ai.provider_failure` | incidents | every model provider failed, burst threshold |
| `ai.spend_threshold` | incidents | platform (trial) tokens today pass the percentage of the daily budget |
| `backup.failed` | incidents | backup script or restore drill fails (shell) |
| `integration.failure` | incidents | a customer integration needs reconnecting, is uninstalled or a Slack post fails |
| `payment.provider_failure`, `payment.event` | incidents, growth | billing webhook; **quiet while `ACF_BILLING_ENABLED` is false** |
| `security.auth_failures` | security | repeated rejected sign-in tokens |
| `security.staff_new_device` | security | a staff member signs in from a browser not seen before (no IP stored) |
| `security.staff_change` | security | staff role, suspension, reveal or feature-flag change |
| `security.permission_change` | security | organization role, member or ownership change |
| `support.critical`, `growth.inquiry` | support | staff intake |
| `growth.milestone` | growth | organization count crosses a multiple of the step |
| `digest.daily`, `digest.weekly` | growth | 07:10 UTC; weekly on Mondays |
| `deploy.workflow` | deployments | CI result on main (shell) |

Digests are computed in SQL from real tables (`acf.ops_digest`): new users, organizations,
activated organizations (first completed review), projects, completed and failed reviews, totals.
A zero is reported as zero. One API instance sends each digest (`acf.ops_claim`).

Messages carry ids, counts and event names only: never customer code, findings text, names or
email addresses. Every send is deduplicated (event + key inside the window), rate limited per
channel, retried twice on network errors, 5xx and short 429s, and logged with its outcome.

## Staff control

`GET /api/v1/staff/slack-events` lists every event with its channel, severity, threshold and
whether it is on. `PUT /api/v1/staff/slack-events/{event}` `{enabled: on|off|default, threshold, reason}`
(staff admin or owner) changes it through `acf.staff_slack_policy`, which writes `platform_audit`
(`slack_policy.<event>.…`), and the change itself is announced in `#portfolio-security`.

## Testing

`tests/test_ops_slack.py` covers routing, severity, dedup, rate limit, retry, kill switch, dry run,
policies and their audit, billing quiet, digests from real counts (including zero), the queue and
AI checks, staff devices and every producer hook, against a mocked Slack transport and a real
PostgreSQL test database.

### Recording external cases

Admins and owners can POST to `/api/v1/staff/intake` using their staff session.
Supply a stable UUID in `reference`, an audit `reason` and a `kind` of
`support`, `critical`, `feedback` or `inquiry`. The first submission per UUID
counts in daily and weekly summaries. Critical support and enterprise inquiries
also alert the support channel with the reference only. Use distinct references
for distinct cases. Cases outside this intake are excluded.
