"""Data retention (owner decision 2026-12-25): staff audit log 3 years, security log (audit events) 1 year.

`acf.purge_expired(batch)` removes at most `batch` expired rows of one kind per call and reports how many it
removed; the API's retention task calls it until nothing is left. Audit events are hash-chained per
organization, so they are removed only as a prefix of each organization's chain, and the hash of the last
removed event is kept in `audit_anchors` so the remaining chain still verifies.
"""

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE audit_anchors (
        organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
        through_event_id bigint NOT NULL,
        anchor_hash varchar(64) NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now())""")
    op.execute("ALTER TABLE audit_anchors ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE audit_anchors FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON audit_anchors FOR SELECT
        USING (organization_id = acf.current_org())""")
    op.execute("GRANT SELECT ON audit_anchors TO acf_app")
    op.execute("CREATE INDEX ix_platform_audit_occurred_at ON acf.platform_audit(occurred_at)")
    op.execute("""CREATE FUNCTION acf.purge_expired(p_batch int)
        RETURNS TABLE (kind text, removed bigint)
        LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
        DECLARE n bigint; lim int := LEAST(GREATEST(p_batch, 1), 10000);
        BEGIN
          DELETE FROM acf.platform_audit WHERE id IN (
            SELECT id FROM acf.platform_audit WHERE occurred_at < now() - interval '3 years'
            ORDER BY id LIMIT lim);
          GET DIAGNOSTICS n = ROW_COUNT;
          kind := 'staff_audit'; removed := n; RETURN NEXT;

          -- The oldest expired events; per organization everything up to its newest expired event goes, so
          -- what remains is always an unbroken tail of the chain.
          WITH expired AS (
            SELECT e.organization_id, e.id FROM audit_events e
            WHERE e.occurred_at < now() - interval '1 year' ORDER BY e.id LIMIT lim),
          cut AS (SELECT organization_id, max(id) AS through_id FROM expired GROUP BY organization_id),
          anchored AS (
            INSERT INTO audit_anchors AS a (organization_id, through_event_id, anchor_hash, updated_at)
            SELECT c.organization_id, c.through_id, e.hash, now()
            FROM cut c JOIN audit_events e ON e.id = c.through_id
            ON CONFLICT (organization_id) DO UPDATE
              SET through_event_id = excluded.through_event_id, anchor_hash = excluded.anchor_hash,
                  updated_at = excluded.updated_at
              WHERE a.through_event_id < excluded.through_event_id
            RETURNING a.organization_id)
          DELETE FROM audit_events e USING cut c
          WHERE e.organization_id = c.organization_id AND e.id <= c.through_id;
          GET DIAGNOSTICS n = ROW_COUNT;
          kind := 'security_log'; removed := n; RETURN NEXT;
        END $$""")
    op.execute("REVOKE ALL ON FUNCTION acf.purge_expired(int) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION acf.purge_expired(int) TO acf_app")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.purge_expired(int)")
    op.execute("DROP INDEX acf.ix_platform_audit_occurred_at")
    op.execute("DROP TABLE audit_anchors")
