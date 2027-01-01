"""One product-event taxonomy (object_action), recording paths that do not depend on a tenant, and the staff
Growth view (docs/analytics/EVENTS.md).

- Renames the first event names to the taxonomy: signup -> signup_completed, org_created ->
  organization_created, connector_connected -> integration_used (provider -> integration).
- acf.record_product_event: events that belong to no organization (anonymous page views, a signed-in
  person's interactions, billing webhooks), limited to those names.
- acf.record_product_event_once: returning_session (once per person per UTC day, never on the sign-up day),
  first_value_reached and onboarding_completed (once per person). The check and insert are one statement
  under a per-person advisory lock, so two parallel requests cannot both record.
- Backfills first_value_reached / onboarding_completed for people who already reached them, from the
  reviews and sources tables (dated when it happened), so Growth does not undercount earlier sign-ups.
- acf.billing_plan_of: an organization's plan key, so a billing webhook can tell a paid conversion
  (default -> paid) from a cancellation (paid -> default).
- acf.staff_growth: sign-ups, activation, D1/D7/D30 cohorts, funnel, features, sources, support and
  subscriptions from this database; staff accounts excluded. Revision id fits VARCHAR(32).
- Keeps OLD_NAMES allowed in ck_product_events_name so the previous API release keeps writing during rollout."""

from alembic import op

revision = "b0032"
down_revision = "b0031"
branch_labels = depends_on = None

NAMES = (
    # interactions (sent by the web app; never state changes)
    "landing_viewed",
    "signup_started",
    "onboarding_started",
    "feature_used",
    "search_performed",
    "support_requested",
    # state changes (recorded by the API where they happen)
    "signup_completed",
    "email_verified",
    "organization_created",
    "onboarding_completed",
    "source_added",
    "review_started",
    "review_completed",
    "first_value_reached",
    "report_exported",
    "share_created",
    "plan_created",
    "integration_used",
    "returning_session",
    "referral_attributed",
    "subscription_started",
    "subscription_converted",
    "subscription_cancelled",
)
OLD_NAMES = (
    "signup",
    "org_created",
    "source_added",
    "review_started",
    "review_completed",
    "report_exported",
    "share_created",
    "plan_created",
    "connector_connected",
)
UNTENANTED = (
    "landing_viewed",
    "signup_started",
    "onboarding_started",
    "feature_used",
    "search_performed",
    "support_requested",
    "subscription_converted",
    "subscription_cancelled",
)

GROWTH = r"""
WITH staff AS (SELECT user_id FROM acf.staff),
people AS (
  SELECT u.id, u.created_at FROM public.users u WHERE u.id NOT IN (SELECT user_id FROM staff)),
ev AS (
  SELECT e.name, e.user_id, e.props, e.occurred_at FROM public.product_events e
  WHERE e.user_id IS NULL OR e.user_id NOT IN (SELECT user_id FROM staff)),
activated AS (SELECT DISTINCT user_id FROM ev WHERE name = 'first_value_reached' AND user_id IS NOT NULL),
returned AS (SELECT DISTINCT user_id FROM ev WHERE name = 'returning_session' AND user_id IS NOT NULL),
today AS (SELECT (now() AT TIME ZONE 'UTC')::date AS d),
recent AS (SELECT p.* FROM people p WHERE p.created_at >= now() - interval '30 days'),
cohorts AS (
  SELECT w.week,
    (SELECT count(*) FROM people p WHERE (p.created_at AT TIME ZONE 'UTC') >= w.week
       AND (p.created_at AT TIME ZONE 'UTC') < w.week + interval '1 week') AS size,
    (SELECT jsonb_object_agg(k.n, CASE
       WHEN (now() AT TIME ZONE 'UTC') < w.week + interval '1 week' + make_interval(days => k.n) THEN NULL
       ELSE (SELECT count(*) FROM people p WHERE (p.created_at AT TIME ZONE 'UTC') >= w.week
         AND (p.created_at AT TIME ZONE 'UTC') < w.week + interval '1 week'
         AND EXISTS (SELECT 1 FROM ev WHERE ev.user_id = p.id
           AND ev.occurred_at >= p.created_at + make_interval(days => k.n))) END)
     FROM (VALUES (1), (7), (30)) k(n)) AS kept
  FROM generate_series(date_trunc('week', now() AT TIME ZONE 'UTC') - interval '11 weeks',
                       date_trunc('week', now() AT TIME ZONE 'UTC'), interval '1 week') w(week))
SELECT jsonb_build_object(
  'generated_at', now(),
  'signups_daily', (SELECT jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'count',
      (SELECT count(*) FROM people p WHERE (p.created_at AT TIME ZONE 'UTC')::date = d.day)) ORDER BY d.day)
    FROM (SELECT generate_series((SELECT d FROM today) - 29, (SELECT d FROM today), interval '1 day')::date AS day) d),
  'signups_weekly', (SELECT jsonb_agg(jsonb_build_object('week', to_char(w.week, 'YYYY-MM-DD'), 'count',
      (SELECT count(*) FROM people p WHERE (p.created_at AT TIME ZONE 'UTC') >= w.week
        AND (p.created_at AT TIME ZONE 'UTC') < w.week + interval '1 week')) ORDER BY w.week)
    FROM generate_series(date_trunc('week', now() AT TIME ZONE 'UTC') - interval '11 weeks',
                         date_trunc('week', now() AT TIME ZONE 'UTC'), interval '1 week') w(week)),
  'activation', (SELECT jsonb_build_object('window_days', 90, 'signups', count(*),
      'activated', count(*) FILTER (WHERE p.id IN (SELECT user_id FROM activated)))
    FROM people p WHERE p.created_at >= now() - interval '90 days'),
  'cohorts', (SELECT jsonb_agg(jsonb_build_object('week', to_char(c.week, 'YYYY-MM-DD'), 'size', c.size,
      'd1', c.kept->'1', 'd7', c.kept->'7', 'd30', c.kept->'30') ORDER BY c.week DESC) FROM cohorts c),
  'funnel', jsonb_build_object('window_days', 30,
    'visits', (SELECT count(*) FROM ev WHERE name = 'landing_viewed' AND occurred_at >= now() - interval '30 days'),
    'signups', (SELECT count(*) FROM recent),
    'activated', (SELECT count(*) FROM recent WHERE id IN (SELECT user_id FROM activated)),
    'returning', (SELECT count(*) FROM recent WHERE id IN (SELECT user_id FROM returned))),
  'features', coalesce((SELECT jsonb_agg(jsonb_build_object('feature', f.feature, 'events', f.n, 'people', f.people)
      ORDER BY f.n DESC, f.feature) FROM (
      SELECT props->>'feature' AS feature, count(*) n, count(DISTINCT user_id) people FROM ev
      WHERE name = 'feature_used' AND props ? 'feature' AND occurred_at >= now() - interval '30 days'
      GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15) f), '[]'::jsonb),
  'actions', coalesce((SELECT jsonb_agg(jsonb_build_object('name', a.name, 'events', a.n, 'people', a.people)
      ORDER BY a.n DESC, a.name) FROM (
      SELECT name, count(*) n, count(DISTINCT user_id) people FROM ev
      WHERE occurred_at >= now() - interval '30 days' AND name IN ('source_added', 'review_started',
        'review_completed', 'report_exported', 'share_created', 'plan_created', 'integration_used')
      GROUP BY 1) a), '[]'::jsonb),
  'integrations', coalesce((SELECT jsonb_agg(jsonb_build_object('integration', i.integration, 'events', i.n)
      ORDER BY i.n DESC, i.integration) FROM (
      SELECT props->>'integration' AS integration, count(*) n FROM ev
      WHERE name = 'integration_used' AND props ? 'integration' AND occurred_at >= now() - interval '90 days'
      GROUP BY 1) i), '[]'::jsonb),
  'sources', coalesce((SELECT jsonb_agg(jsonb_build_object('source', s.source, 'signups', s.n)
      ORDER BY s.n DESC, s.source) FROM (
      SELECT coalesce(props->>'utm_source', CASE WHEN (props->>'referred')::boolean THEN 'referral' END, 'direct')
        AS source, count(*) n FROM ev
      WHERE name = 'signup_completed' AND occurred_at >= now() - interval '90 days' GROUP BY 1) s), '[]'::jsonb),
  'campaigns', coalesce((SELECT jsonb_agg(jsonb_build_object('campaign', c.campaign, 'medium', c.medium,
      'signups', c.n) ORDER BY c.n DESC, c.campaign) FROM (
      SELECT props->>'utm_campaign' AS campaign, props->>'utm_medium' AS medium, count(*) n FROM ev
      WHERE name = 'signup_completed' AND props ? 'utm_campaign' AND occurred_at >= now() - interval '90 days'
      GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 15) c), '[]'::jsonb),
  'referrers', coalesce((SELECT jsonb_agg(jsonb_build_object('referrer', r.referrer, 'visits', r.n)
      ORDER BY r.n DESC, r.referrer) FROM (
      SELECT coalesce(props->>'referrer', 'direct') AS referrer, count(*) n FROM ev
      WHERE name = 'landing_viewed' AND occurred_at >= now() - interval '30 days' GROUP BY 1) r), '[]'::jsonb),
  'support', jsonb_build_object('window_days', 30,
    'requests', (SELECT count(*) FROM ev WHERE name = 'support_requested'
      AND occurred_at >= now() - interval '30 days'),
    'by_channel', coalesce((SELECT jsonb_object_agg(ch, n) FROM (
      SELECT coalesce(props->>'channel', 'other') ch, count(*) n FROM ev WHERE name = 'support_requested'
      AND occurred_at >= now() - interval '30 days' GROUP BY 1) x), '{}'::jsonb)),
  'subscriptions', (SELECT jsonb_build_object('window_days', 90,
      'started', count(*) FILTER (WHERE name = 'subscription_started'),
      'converted', count(*) FILTER (WHERE name = 'subscription_converted'),
      'cancelled', count(*) FILTER (WHERE name = 'subscription_cancelled'))
    FROM ev WHERE occurred_at >= now() - interval '90 days')
) AS growth
"""


def secure(signature: str) -> None:
    op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION {signature} TO acf_app")


def _names(values: tuple[str, ...]) -> str:
    return ",".join(f"'{n}'" for n in values)


def upgrade() -> None:
    op.execute("ALTER TABLE product_events DROP CONSTRAINT IF EXISTS product_events_name_check")
    op.execute("UPDATE product_events SET name = 'signup_completed' WHERE name = 'signup'")
    op.execute("UPDATE product_events SET name = 'organization_created' WHERE name = 'org_created'")
    op.execute("""UPDATE product_events SET name = 'integration_used',
        props = (props - 'provider') || CASE WHEN props ? 'provider'
          THEN jsonb_build_object('integration', props->'provider', 'action', 'connected')
          ELSE jsonb_build_object('action', 'connected') END
        WHERE name = 'connector_connected'""")
    allowed = tuple(dict.fromkeys(NAMES + OLD_NAMES))
    op.execute(f"ALTER TABLE product_events ADD CONSTRAINT ck_product_events_name CHECK (name IN ({_names(allowed)}))")
    op.execute("CREATE INDEX ix_product_events_user ON product_events (user_id, name, occurred_at)")

    op.execute(f"""CREATE FUNCTION acf.record_product_event(p_name text, p_org uuid, p_usr uuid, p_props jsonb)
        RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$ BEGIN
            IF p_name NOT IN ({_names(UNTENANTED)}) THEN RAISE EXCEPTION 'not an untenanted event: %', p_name; END IF;
            INSERT INTO public.product_events(organization_id, user_id, name, props)
            VALUES (p_org, p_usr, p_name, coalesce(p_props, '{{}}'::jsonb));
        END $$""")  # noqa: S608 - constant names
    secure("acf.record_product_event(text, uuid, uuid, jsonb)")

    op.execute("""CREATE FUNCTION acf.record_product_event_once(p_name text, p_org uuid, p_usr uuid, p_props jsonb)
        RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$
        DECLARE
            day date := (now() AT TIME ZONE 'UTC')::date;
            signed_up timestamptz;
        BEGIN
            IF p_usr IS NULL THEN RETURN false; END IF;
            IF p_name NOT IN ('returning_session', 'first_value_reached', 'onboarding_completed') THEN
                RAISE EXCEPTION 'not a once-only event: %', p_name;
            END IF;
            PERFORM pg_advisory_xact_lock(hashtextextended('product-event:' || p_name || ':' || p_usr::text, 0));
            IF p_name = 'returning_session' THEN
                SELECT created_at INTO signed_up FROM public.users WHERE id = p_usr;
                IF signed_up IS NULL OR (signed_up AT TIME ZONE 'UTC')::date >= day THEN RETURN false; END IF;
                IF EXISTS (SELECT 1 FROM public.product_events WHERE user_id = p_usr AND name = p_name
                           AND occurred_at >= day::timestamp AT TIME ZONE 'UTC') THEN RETURN false; END IF;
            ELSIF EXISTS (SELECT 1 FROM public.product_events WHERE user_id = p_usr AND name = p_name) THEN
                RETURN false;
            END IF;
            INSERT INTO public.product_events(organization_id, user_id, name, props)
            VALUES (p_org, p_usr, p_name, coalesce(p_props, '{}'::jsonb));
            RETURN true;
        END $$""")
    secure("acf.record_product_event_once(text, uuid, uuid, jsonb)")

    # Billing webhooks run without a tenant: the plan before and after an event decides converted/cancelled.
    op.execute("""CREATE FUNCTION acf.billing_plan_of(p_org uuid) RETURNS text
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$ SELECT plan_key::text FROM public.organizations WHERE id = p_org $$""")
    secure("acf.billing_plan_of(uuid)")

    # People who reached these steps before the events existed (dated when it happened).
    op.execute("""INSERT INTO product_events(organization_id, user_id, name, props, occurred_at)
        SELECT DISTINCT ON (r.requested_by) r.organization_id, r.requested_by, 'first_value_reached',
               '{"value": "review_completed"}'::jsonb, coalesce(r.finished_at, r.updated_at)
        FROM reviews r JOIN users u ON u.id = r.requested_by
        WHERE r.status = 'completed' AND r.requested_by IS NOT NULL
        ORDER BY r.requested_by, coalesce(r.finished_at, r.updated_at)""")
    op.execute("""INSERT INTO product_events(organization_id, user_id, name, props, occurred_at)
        SELECT DISTINCT ON (s.created_by) s.organization_id, s.created_by, 'onboarding_completed', '{}'::jsonb,
               s.created_at
        FROM product_sources s JOIN users u ON u.id = s.created_by
        WHERE s.created_by IS NOT NULL
        ORDER BY s.created_by, s.created_at""")

    op.execute(f"""CREATE FUNCTION acf.staff_growth(text, uuid, integer) RETURNS SETOF jsonb
        LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$ BEGIN
            IF acf.staff_role() IS NULL THEN RETURN; END IF;
            RETURN QUERY {GROWTH};
        END $$""")
    secure("acf.staff_growth(text, uuid, integer)")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.staff_growth(text, uuid, integer)")
    op.execute("DROP FUNCTION acf.billing_plan_of(uuid)")
    op.execute("DROP FUNCTION acf.record_product_event_once(text, uuid, uuid, jsonb)")
    op.execute("DROP FUNCTION acf.record_product_event(text, uuid, uuid, jsonb)")
    op.execute("DROP INDEX ix_product_events_user")
    op.execute("ALTER TABLE product_events DROP CONSTRAINT ck_product_events_name")
    kept = _names(tuple({"signup_completed", "organization_created", "integration_used"} | set(OLD_NAMES)))
    op.execute(f"DELETE FROM product_events WHERE name NOT IN ({kept})")  # noqa: S608 - constant names
    op.execute("UPDATE product_events SET name = 'signup' WHERE name = 'signup_completed'")
    op.execute("UPDATE product_events SET name = 'org_created' WHERE name = 'organization_created'")
    op.execute("""UPDATE product_events SET name = 'connector_connected',
        props = (props - 'integration' - 'action') || CASE WHEN props ? 'integration'
          THEN jsonb_build_object('provider', props->'integration') ELSE '{}'::jsonb END
        WHERE name = 'integration_used'""")
    op.execute(
        f"ALTER TABLE product_events ADD CONSTRAINT product_events_name_check CHECK (name IN ({_names(OLD_NAMES)}))"
    )
