"""Plans and Stripe test-mode billing: organization plan, subscription per organization, idempotent events.

organizations.plan_key and plan_subscriptions are written only through acf.billing_apply, which the API
calls after verifying a Stripe webhook signature. Tenants can read their own subscription row."""

from alembic import op

revision = "b0022"
down_revision = "b0021"
branch_labels = depends_on = None

APPLY = """
DECLARE
    target uuid := $3;
BEGIN
    -- Idempotent by Stripe event id: a replayed or retried event changes nothing.
    INSERT INTO public.billing_events(id, type, organization_id) VALUES ($1, $2, NULL) ON CONFLICT (id) DO NOTHING;
    IF NOT FOUND THEN RETURN 'duplicate'; END IF;
    IF target IS NULL AND $4 IS NOT NULL THEN
        SELECT organization_id INTO target FROM public.plan_subscriptions WHERE stripe_customer_id = $4;
    END IF;
    IF target IS NULL OR NOT EXISTS (SELECT FROM public.organizations WHERE id = target) THEN
        RETURN 'unmatched';
    END IF;
    UPDATE public.billing_events SET organization_id = target WHERE id = $1;
    INSERT INTO public.plan_subscriptions AS s
        (organization_id, stripe_customer_id, stripe_subscription_id, plan_key, status, current_period_end)
    VALUES (target, $4, $5, coalesce($6, $8), coalesce($7, 'incomplete'), $9)
    ON CONFLICT (organization_id) DO UPDATE SET
        stripe_customer_id = coalesce(excluded.stripe_customer_id, s.stripe_customer_id),
        stripe_subscription_id = coalesce(excluded.stripe_subscription_id, s.stripe_subscription_id),
        plan_key = coalesce($6, s.plan_key),
        status = coalesce($7, s.status),
        current_period_end = coalesce(excluded.current_period_end, s.current_period_end),
        updated_at = now();
    -- Paid features only while the subscription is in good standing; otherwise the default plan.
    UPDATE public.organizations o SET plan_key = CASE
        WHEN s.status IN ('active', 'trialing', 'past_due') THEN s.plan_key ELSE $8 END
    FROM public.plan_subscriptions s WHERE s.organization_id = target AND o.id = target;
    RETURN 'applied';
END
"""

# The application role has table-level UPDATE on organizations (renames); this guard keeps plan_key
# writable only by acf.billing_apply (SECURITY DEFINER, runs as the owner) and by migrations.
GUARD = """
BEGIN
    IF current_user = 'acf_app' AND (TG_OP = 'INSERT' AND NEW.plan_key IS DISTINCT FROM 'launch'
            OR TG_OP = 'UPDATE' AND NEW.plan_key IS DISTINCT FROM OLD.plan_key) THEN
        RAISE EXCEPTION 'permission denied: plan_key is set by billing only' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END
"""

SIGNATURE = "acf.billing_apply(varchar, varchar, uuid, varchar, varchar, varchar, varchar, varchar, timestamptz)"


def upgrade() -> None:
    op.execute("ALTER TABLE organizations ADD COLUMN plan_key varchar(40) NOT NULL DEFAULT 'launch'")
    op.execute("""CREATE TABLE plan_subscriptions (
        organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
        stripe_customer_id varchar(255) UNIQUE,
        stripe_subscription_id varchar(255),
        plan_key varchar(40) NOT NULL,
        status varchar(32) NOT NULL,
        current_period_end timestamptz,
        updated_at timestamptz NOT NULL DEFAULT now())""")
    op.execute("""CREATE TABLE billing_events (
        id varchar(255) PRIMARY KEY,
        type varchar(100) NOT NULL,
        organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
        received_at timestamptz NOT NULL DEFAULT now())""")
    for table in ("plan_subscriptions", "billing_events"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""CREATE POLICY tenant_isolation ON {table} FOR SELECT
            USING (organization_id = acf.current_org())""")
        op.execute(f"GRANT SELECT ON {table} TO acf_app")
    op.execute(f"""CREATE FUNCTION acf.billing_apply(varchar, varchar, uuid, varchar, varchar, varchar, varchar,
            varchar, timestamptz) RETURNS text
        LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ {APPLY} $$""")
    signature = SIGNATURE
    op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION {signature} TO acf_app")
    op.execute(f"""CREATE FUNCTION acf.guard_plan_key() RETURNS trigger
        LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ {GUARD} $$""")
    op.execute("""CREATE TRIGGER guard_plan_key BEFORE INSERT OR UPDATE OF plan_key ON organizations
        FOR EACH ROW EXECUTE FUNCTION acf.guard_plan_key()""")


def downgrade() -> None:
    op.execute("DROP TRIGGER guard_plan_key ON organizations")
    op.execute("DROP FUNCTION acf.guard_plan_key()")
    op.execute(f"DROP FUNCTION {SIGNATURE}")
    op.execute("DROP TABLE billing_events")
    op.execute("DROP TABLE plan_subscriptions")
    op.execute("ALTER TABLE organizations DROP COLUMN plan_key")
