"""Static repository metadata for immutable source archives."""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE source_indexes (
        organization_id uuid NOT NULL, source_id uuid NOT NULL, payload jsonb NOT NULL,
        PRIMARY KEY (organization_id, source_id),
        CONSTRAINT fk_index_source FOREIGN KEY (organization_id, source_id)
        REFERENCES product_sources(organization_id, id) ON DELETE CASCADE)""")
    op.execute("ALTER TABLE source_indexes ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE source_indexes FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON source_indexes FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON source_indexes TO acf_app")


def downgrade() -> None:
    raise RuntimeError("Additive migration only")
