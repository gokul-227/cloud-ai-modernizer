"""Ordered organisation AI providers."""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE ai_providers (
        id uuid PRIMARY KEY,
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        priority integer NOT NULL CHECK (priority BETWEEN 1 AND 3),
        kind text NOT NULL, base_url text NOT NULL, model text NOT NULL,
        sealed_key text, last_four varchar(4),
        UNIQUE (organization_id, priority) DEFERRABLE INITIALLY DEFERRED)""")
    op.execute("ALTER TABLE ai_providers ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE ai_providers FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON ai_providers FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON ai_providers TO acf_app")


def downgrade() -> None:
    raise RuntimeError("Additive migration only")
