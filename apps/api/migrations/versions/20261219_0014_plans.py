"""Versioned migration plans."""

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE migration_plans (
        id uuid PRIMARY KEY, organization_id uuid NOT NULL, project_id uuid NOT NULL,
        version integer NOT NULL, revision integer NOT NULL, cloud varchar(8) NOT NULL,
        status varchar(12) NOT NULL CHECK (status IN ('draft','approved')), payload jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_plan_version UNIQUE (organization_id, project_id, version),
        CONSTRAINT fk_plan_project FOREIGN KEY (organization_id, project_id)
        REFERENCES projects(organization_id, id) ON DELETE CASCADE)""")
    op.execute("ALTER TABLE migration_plans ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE migration_plans FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON migration_plans FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    op.execute("GRANT SELECT, INSERT, UPDATE ON migration_plans TO acf_app")


def downgrade() -> None:
    raise RuntimeError("Additive migration only")
