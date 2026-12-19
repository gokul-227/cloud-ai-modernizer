"""Look up a provisioned identity before binding the user RLS context."""

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE FUNCTION acf.workos_user(subject text)
        RETURNS TABLE(id uuid, email text)
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
        SELECT u.id, u.email::text FROM users u WHERE u.external_subject = subject
        AND starts_with(subject, 'user_') $$""")
    op.execute("REVOKE ALL ON FUNCTION acf.workos_user(text) FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION acf.workos_user(text) TO acf_app")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.workos_user(text)")
