"""AI usage ledger: one row per model call (counts only, never prompt or code text)."""

from alembic import op

revision = "b0018"
down_revision = "0020"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE ai_usage (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        review_id uuid,
        stage varchar(40) NOT NULL,
        provider varchar(40) NOT NULL,
        model varchar(200) NOT NULL,
        tokens_in integer NOT NULL DEFAULT 0 CHECK (tokens_in >= 0),
        tokens_out integer NOT NULL DEFAULT 0 CHECK (tokens_out >= 0),
        estimated boolean NOT NULL DEFAULT false,
        platform boolean NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now())""")
    op.execute("CREATE INDEX ix_ai_usage_org_created ON ai_usage (organization_id, created_at)")
    op.execute("ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE ai_usage FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON ai_usage FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    # Append-only ledger for the app role: no UPDATE/DELETE (rows go with the organization).
    op.execute("GRANT SELECT, INSERT ON ai_usage TO acf_app")


def downgrade() -> None:
    op.execute("DROP TABLE ai_usage")
