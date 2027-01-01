"""Startup lookup of reviews a restart interrupted (in-process review mode).

Revision ID: b0029
Revises: b0028
"""

from alembic import op

revision = "b0029"
down_revision = "b0028"
branch_labels = depends_on = None


def upgrade() -> None:
    # Function only (no table change): the API has no tenant context at startup, so this narrow lookup
    # returns (review id, org id) and the engine updates each review under that organization's RLS binding.
    op.execute("""CREATE FUNCTION acf.interrupted_reviews()
        RETURNS TABLE (id uuid, organization_id uuid)
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        SELECT r.id, r.organization_id FROM public.reviews r WHERE r.status IN ('queued', 'running') $$""")
    op.execute("REVOKE ALL ON FUNCTION acf.interrupted_reviews() FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION acf.interrupted_reviews() TO acf_app")


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS acf.interrupted_reviews()")
