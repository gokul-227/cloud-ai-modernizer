"""Archive retention lookup (ASM-F-012): uploaded/imported source archives older than N days.

Used only when ACF_ARCHIVE_RETENTION_DAYS > 0 (default 0: off, owner decision pending). The narrow SECURITY
DEFINER lookup returns ids only; each archive is then removed under its own organization's RLS binding."""

from alembic import op

revision = "b0024"
down_revision = "b0023"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE FUNCTION acf.expired_archives(integer, integer)
        RETURNS TABLE (organization_id uuid, id uuid)
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        SELECT s.organization_id, s.id FROM public.product_sources s
        WHERE s.storage_key IS NOT NULL AND $1 > 0 AND s.created_at < now() - make_interval(days => $1)
        ORDER BY s.created_at LIMIT $2 $$""")
    op.execute("REVOKE ALL ON FUNCTION acf.expired_archives(integer, integer) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION acf.expired_archives(integer, integer) TO acf_app")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.expired_archives(integer, integer)")
