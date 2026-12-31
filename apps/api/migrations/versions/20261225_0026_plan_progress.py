"""Plan progress tracking (ASM-F-073): an append-only log of status changes per plan component.

The latest row per component is its current status; earlier rows are its history. Additive only."""

from alembic import op

revision = "b0026"
down_revision = "b0025"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("""CREATE TABLE plan_item_progress (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        project_id uuid NOT NULL,
        plan_version integer NOT NULL,
        component_id varchar(200) NOT NULL,
        status varchar(12) NOT NULL CHECK (status IN ('not_started','in_progress','done','blocked')),
        note text CHECK (note IS NULL OR char_length(note) <= 1000),
        actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_plan_progress_plan FOREIGN KEY (organization_id, project_id, plan_version)
            REFERENCES migration_plans (organization_id, project_id, version) ON DELETE CASCADE
    )""")
    op.execute(
        "CREATE INDEX ix_plan_item_progress_item ON plan_item_progress "
        "(organization_id, project_id, plan_version, component_id, created_at)"
    )
    op.execute("ALTER TABLE plan_item_progress ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE plan_item_progress FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON plan_item_progress FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    op.execute("GRANT SELECT, INSERT ON plan_item_progress TO acf_app")


def downgrade() -> None:
    raise RuntimeError("Additive migration only")
