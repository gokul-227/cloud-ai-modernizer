"""Key rotation (ASM-F-093): list the organizations that hold sealed credentials, ids only, for the re-seal job.

SECURITY DEFINER like acf.expired_archives: it returns no secret and no other column. Additive only."""

from alembic import op

revision = "b0027"
down_revision = "b0026"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE FUNCTION acf.orgs_with_sealed_values()
        RETURNS TABLE (organization_id uuid)
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        SELECT organization_id FROM public.integrations WHERE credential_ref LIKE 'enc:%'
        UNION
        SELECT organization_id FROM public.ai_providers WHERE sealed_key LIKE 'enc:%' $$""")
    op.execute("REVOKE ALL ON FUNCTION acf.orgs_with_sealed_values() FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION acf.orgs_with_sealed_values() TO acf_app")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.orgs_with_sealed_values()")
