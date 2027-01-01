"""Prospective archive expiry. Existing archives have no retention marker."""

from alembic import op

revision = "b0028"
down_revision = "b0027"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE FUNCTION acf.due_uploads(integer)
        RETURNS TABLE (organization_id uuid, id uuid, days integer)
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        SELECT s.organization_id, s.id, p.days FROM public.product_sources s
        JOIN (VALUES (7),(30),(90)) p(days) ON s.stats->>'retention_days' = p.days::text
        WHERE s.storage_key IS NOT NULL AND s.created_at < now() - make_interval(days => p.days)
        ORDER BY s.created_at LIMIT $1 $$""")
    op.execute("REVOKE ALL ON FUNCTION acf.due_uploads(integer) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION acf.due_uploads(integer) TO acf_app")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.due_uploads(integer)")
