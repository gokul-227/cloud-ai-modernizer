"""First-party product analytics: a small event table (ids and counts only) and a staff funnel view."""

from alembic import op

revision = "b0019"
down_revision = "b0018"
branch_labels = depends_on = None

NAMES = (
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

FUNNEL = """SELECT to_char(w.week, 'YYYY-MM-DD') AS week,
      coalesce((SELECT jsonb_object_agg(name, n) FROM (
        SELECT name, count(*) n FROM public.product_events
        WHERE occurred_at >= w.week AND occurred_at < w.week + interval '1 week' GROUP BY name) c),
        '{}'::jsonb) AS counts
      FROM generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week')
        AS w(week)
      ORDER BY w.week DESC"""


def secure(signature: str) -> None:
    op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION {signature} TO acf_app")


def upgrade() -> None:
    names = ",".join(f"'{n}'" for n in NAMES)
    op.execute(f"""CREATE TABLE product_events (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
        user_id uuid,
        name varchar(40) NOT NULL CHECK (name IN ({names})),
        props jsonb NOT NULL DEFAULT '{{}}'::jsonb
          CHECK (jsonb_typeof(props) = 'object' AND length(props::text) <= 512),
        occurred_at timestamptz NOT NULL DEFAULT now())""")
    op.execute("CREATE INDEX ix_product_events_occurred ON product_events (occurred_at, name)")
    op.execute("ALTER TABLE product_events ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE product_events FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON product_events FOR ALL
        USING (organization_id = acf.current_org())
        WITH CHECK (organization_id = acf.current_org()
          OR (organization_id IS NULL AND user_id = acf.current_user_id()))""")
    op.execute("GRANT SELECT, INSERT ON product_events TO acf_app")
    # Account deletion: the person's events stay as anonymous counts.
    op.execute("""CREATE FUNCTION acf.forget_product_events() RETURNS void
        LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$ UPDATE public.product_events SET user_id = NULL
              WHERE acf.current_user_id() IS NOT NULL AND user_id = acf.current_user_id() $$""")
    secure("acf.forget_product_events()")
    op.execute(f"""CREATE FUNCTION acf.staff_funnel(text, uuid, integer) RETURNS SETOF jsonb
        LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$ BEGIN
            IF acf.staff_role() IS NULL THEN RETURN; END IF;
            RETURN QUERY SELECT to_jsonb(item) FROM ({FUNNEL} LIMIT 21 OFFSET $3) item;
        END $$""")  # noqa: S608 - constant fragments
    secure("acf.staff_funnel(text, uuid, integer)")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.staff_funnel(text, uuid, integer)")
    op.execute("DROP FUNCTION acf.forget_product_events()")
    op.execute("DROP TABLE product_events")
