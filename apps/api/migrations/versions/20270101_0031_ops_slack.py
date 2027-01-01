"""Owner Slack alerts (domains/ops): staff policies, staff devices, ops counters and digests, Slack event receipts.

Platform tables live in schema acf without tenant grants, like acf.staff; the API reaches them only through
SECURITY DEFINER functions that return ids and counts. Every staff change is written to acf.platform_audit.
Additive only."""

from alembic import op

revision = "b0031"
down_revision = "b0030"
branch_labels = depends_on = None


def function(signature: str, result: str, body: str, language: str = "sql", volatility: str = "stable") -> None:
    op.execute(f"""CREATE FUNCTION acf.{signature} RETURNS {result}
        LANGUAGE {language} {volatility} SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$ {body} $$""")
    op.execute(f"REVOKE ALL ON FUNCTION acf.{signature} FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION acf.{signature} TO acf_app")


def upgrade() -> None:
    op.execute("""CREATE TABLE acf.slack_policies (
        event text PRIMARY KEY CHECK (event ~ '^[a-z_]+\\.[a-z_]+$'),
        enabled boolean, threshold integer CHECK (threshold IS NULL OR threshold BETWEEN 1 AND 100000000),
        reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 300),
        updated_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())""")
    op.execute("""CREATE TABLE acf.staff_devices (
        user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        fingerprint text NOT NULL CHECK (length(fingerprint) = 64),
        label text NOT NULL DEFAULT '', first_seen timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, fingerprint))""")
    op.execute("CREATE TABLE acf.ops_runs (key text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())")
    op.execute("""CREATE TABLE acf.slack_event_receipts (
        event_id text PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now())""")
    op.execute("CREATE INDEX slack_event_receipts_age ON acf.slack_event_receipts (received_at)")

    op.execute("""CREATE UNIQUE INDEX intake_reference ON acf.platform_audit(target)
                  WHERE action LIKE 'intake.%'""")
    function(
        "staff_intake(text,uuid,text)",
        "boolean",
        """
        BEGIN
          IF coalesce(acf.staff_role(),'') NOT IN ('admin','owner')
             OR $1 NOT IN ('support','critical','feedback','inquiry') THEN RETURN false; END IF;
          INSERT INTO acf.platform_audit(actor, action, target, reason)
            VALUES (acf.current_user_id(), 'intake.' || $1, $2::text, $3)
            ON CONFLICT DO NOTHING;
          RETURN FOUND;
        END""",
        "plpgsql",
        "volatile",
    )
    # Effective overrides, readable by the app for routing (no secrets, no tenant data).
    function(
        "slack_policies()",
        "TABLE (event text, enabled boolean, threshold integer)",
        "SELECT event, enabled, threshold FROM acf.slack_policies",
    )
    function(
        "staff_slack_policy(text,text,integer,text)",
        "text",
        """
        DECLARE caller uuid := acf.current_user_id(); level_name text := acf.staff_role();
        BEGIN
          IF level_name IS NULL OR level_name NOT IN ('admin','owner') THEN RETURN 'denied'; END IF;
          IF $2 NOT IN ('on','off','default') THEN RETURN 'denied'; END IF;
          IF $2 = 'default' AND $3 IS NULL THEN
            DELETE FROM acf.slack_policies WHERE event = $1;
          ELSE
            INSERT INTO acf.slack_policies(event, enabled, threshold, reason, updated_by)
            VALUES ($1, CASE $2 WHEN 'on' THEN true WHEN 'off' THEN false END, $3, $4, caller)
            ON CONFLICT (event) DO UPDATE SET enabled = excluded.enabled, threshold = excluded.threshold,
              reason = excluded.reason, updated_by = excluded.updated_by, updated_at = now();
          END IF;
          INSERT INTO acf.platform_audit(actor, action, target, reason)
            VALUES (caller, 'slack_policy.' || $2 || coalesce('.threshold=' || $3::text, ''), $1, $4);
          RETURN 'ok';
        END""",
        "plpgsql",
        "volatile",
    )
    # 'first' (the account's first device: recorded quietly), 'new' or 'known'. Staff only.
    function(
        "staff_device_seen(text,text)",
        "text",
        """
        DECLARE caller uuid := acf.current_user_id(); had integer;
        BEGIN
          IF acf.staff_role() IS NULL THEN RETURN 'denied'; END IF;
          IF EXISTS (SELECT FROM acf.staff_devices WHERE user_id = caller AND fingerprint = $1) THEN
            RETURN 'known';
          END IF;
          SELECT count(*) INTO had FROM acf.staff_devices WHERE user_id = caller;
          INSERT INTO acf.staff_devices(user_id, fingerprint, label) VALUES (caller, $1, left($2, 60))
            ON CONFLICT DO NOTHING;
          IF NOT FOUND THEN RETURN 'known'; END IF;
          RETURN CASE WHEN had = 0 THEN 'first' ELSE 'new' END;
        END""",
        "plpgsql",
        "volatile",
    )
    # True for the first caller of a key (digest of the day, milestone, ...), across processes.
    function(
        "ops_claim(text)",
        "boolean",
        "INSERT INTO acf.ops_runs(key) VALUES ($1) ON CONFLICT DO NOTHING RETURNING true",
        "sql",
        "volatile",
    )
    function(
        "slack_event_first(text)",
        "boolean",
        """
        DELETE FROM acf.slack_event_receipts WHERE received_at < now() - interval '1 day';
        INSERT INTO acf.slack_event_receipts(event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING true""",
        "sql",
        "volatile",
    )
    function(
        "ops_queue(integer)",
        "TABLE (waiting bigint, dead_last_hour bigint)",
        """SELECT
          (SELECT count(*) FROM public.review_jobs WHERE status = 'queued'
            AND created_at < now() - make_interval(mins => $1)),
          (SELECT count(*) FROM public.review_jobs WHERE status = 'failed'
            AND updated_at > now() - interval '1 hour')""",
    )
    function(
        "ops_platform_tokens_today()",
        "bigint",
        """SELECT coalesce(sum(tokens_in + tokens_out), 0)::bigint FROM public.ai_usage
           WHERE platform AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'""",
    )
    # Staff overview of customer integrations: never credentials or config.
    function(
        "staff_integrations(text,uuid,integer)",
        "SETOF jsonb",
        """
        BEGIN
          IF acf.staff_role() IS NULL THEN RETURN; END IF;
          RETURN QUERY SELECT to_jsonb(item) FROM (
            SELECT i.id, i.organization_id, o.name AS organization, i.provider, i.display_name AS workspace,
                   i.status, i.created_at, i.last_event_at
            FROM public.integrations i JOIN public.organizations o ON o.id = i.organization_id
            WHERE $1 = '' OR i.provider = $1 OR i.status = $1 OR o.id::text = $1
            ORDER BY i.created_at DESC, i.id LIMIT 21 OFFSET $3) item;
        END""",
        "plpgsql",
    )
    # Real counts only (zero stays zero). Ids and numbers, never names or emails.
    function(
        "ops_digest(timestamptz)",
        "jsonb",
        """SELECT jsonb_build_object(
          'support', (SELECT count(*) FROM acf.platform_audit WHERE occurred_at >= $1
              AND action IN ('intake.support','intake.critical')),
          'feedback', (SELECT count(*) FROM acf.platform_audit WHERE occurred_at >= $1 AND action='intake.feedback'),
          'inquiries', (SELECT count(*) FROM acf.platform_audit WHERE occurred_at >= $1 AND action='intake.inquiry'),
          'new_users', (SELECT count(*) FROM public.users WHERE created_at >= $1
              AND email NOT LIKE '%@deleted.invalid'),
          'new_organizations', (SELECT count(*) FROM public.organizations WHERE created_at >= $1
              AND deleted_at IS NULL),
          'activated_organizations', (SELECT count(*) FROM (SELECT organization_id, min(finished_at) AS first
              FROM public.reviews WHERE status = 'completed' GROUP BY organization_id) f WHERE f.first >= $1),
          'new_projects', (SELECT count(*) FROM public.projects WHERE created_at >= $1),
          'reviews_completed', (SELECT count(*) FROM public.reviews WHERE status = 'completed' AND finished_at >= $1),
          'reviews_failed', (SELECT count(*) FROM public.reviews WHERE status = 'failed' AND finished_at >= $1),
          'organizations', (SELECT count(*) FROM public.organizations WHERE deleted_at IS NULL),
          'organizations_before', (SELECT count(*) FROM public.organizations WHERE deleted_at IS NULL
              AND created_at < $1),
          'users', (SELECT count(*) FROM public.users WHERE email NOT LIKE '%@deleted.invalid'))""",
    )


def downgrade() -> None:
    for signature in (
        "ops_digest(timestamptz)",
        "staff_integrations(text,uuid,integer)",
        "ops_platform_tokens_today()",
        "ops_queue(integer)",
        "slack_event_first(text)",
        "ops_claim(text)",
        "staff_device_seen(text,text)",
        "staff_slack_policy(text,text,integer,text)",
        "slack_policies()",
        "staff_intake(text,uuid,text)",
    ):
        op.execute(f"DROP FUNCTION IF EXISTS acf.{signature}")
    op.execute("DROP INDEX IF EXISTS acf.intake_reference")
    op.execute("DROP TABLE IF EXISTS acf.slack_event_receipts")
    op.execute("DROP TABLE IF EXISTS acf.ops_runs")
    op.execute("DROP TABLE IF EXISTS acf.staff_devices")
    op.execute("DROP TABLE IF EXISTS acf.slack_policies")
