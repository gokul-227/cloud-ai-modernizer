"""Keep trial usage across project deletion, with short-lived in-flight reservations."""

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE review_trial (
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        review_id uuid NOT NULL, expires_at timestamptz,
        PRIMARY KEY (organization_id, review_id))""")
    # Earlier reports did not record provider ownership. Preserve the existing count.
    op.execute("""INSERT INTO review_trial(organization_id,review_id)
        SELECT organization_id,id FROM reviews WHERE status='completed' AND coverage->'ai'->>'used'='true'""")
    op.execute("ALTER TABLE review_trial ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE review_trial FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON review_trial FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON review_trial TO acf_app")


def downgrade() -> None:
    op.execute("DROP TABLE review_trial")
