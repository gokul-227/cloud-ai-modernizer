"""Count the free AI trial per person: record who created each organization.

The trial is shared by every organization the same person created, so creating more organizations does not
add trial reviews. Organizations created before this revision get their creator from the
`organization.created` audit event, falling back to the earliest owner membership.
"""

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE organizations ADD COLUMN created_by uuid REFERENCES users(id) ON DELETE SET NULL")
    op.execute("CREATE INDEX ix_organizations_created_by ON organizations(created_by)")
    op.execute("""UPDATE organizations o SET created_by = COALESCE(
        (SELECT a.actor_id::uuid FROM audit_events a
          WHERE a.organization_id = o.id AND a.action = 'organization.created' AND a.actor_type = 'user'
            AND a.actor_id ~ '^[0-9a-f-]{36}$'
            AND EXISTS (SELECT 1 FROM users u WHERE u.id = a.actor_id::uuid)
          ORDER BY a.occurred_at LIMIT 1),
        (SELECT m.user_id FROM memberships m
          WHERE m.organization_id = o.id AND m.role_key = 'org_owner' ORDER BY m.created_at LIMIT 1))""")
    # The trial belongs to the creator of the current organization (the organization itself when unknown) and
    # counts across every organization they created, deleted ones included, so deleting and recreating an
    # organization does not reset it.
    op.execute("""CREATE FUNCTION acf.trial_holder()
        RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT COALESCE(o.created_by, o.id) FROM organizations o WHERE o.id = acf.current_org() $$""")
    op.execute("""CREATE FUNCTION acf.trial_used()
        RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
        WITH orgs AS (
          SELECT o.id FROM organizations o
          WHERE o.id = acf.current_org() OR (o.created_by IS NOT NULL AND o.created_by = acf.trial_holder()))
        SELECT count(*) FROM (
          SELECT t.review_id FROM review_trial t
            WHERE t.organization_id IN (SELECT id FROM orgs) AND (t.expires_at IS NULL OR t.expires_at > now())
          UNION
          SELECT r.id FROM reviews r
            WHERE r.organization_id IN (SELECT id FROM orgs) AND r.status = 'completed'
              AND r.coverage->'ai'->>'used' = 'true' AND r.coverage->'ai'->>'platform' IS NULL
        ) AS assisted $$""")
    for fn in ("trial_holder", "trial_used"):
        op.execute(f"REVOKE ALL ON FUNCTION acf.{fn}() FROM PUBLIC")
        op.execute(f"GRANT EXECUTE ON FUNCTION acf.{fn}() TO acf_app")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.trial_used()")
    op.execute("DROP FUNCTION acf.trial_holder()")
    op.execute("ALTER TABLE organizations DROP COLUMN created_by")
