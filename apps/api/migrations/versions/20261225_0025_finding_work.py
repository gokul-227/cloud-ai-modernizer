"""Finding assignee, due date and comments (ASM-F-019). Additive: two nullable columns and one new table."""

from alembic import op

revision = "b0025"
down_revision = "b0024"
branch_labels = depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE review_findings ADD COLUMN assignee_id uuid REFERENCES users(id) ON DELETE SET NULL")
    op.execute("ALTER TABLE review_findings ADD COLUMN due_date date")
    op.execute("CREATE INDEX ix_review_findings_assignee ON review_findings (organization_id, assignee_id)")
    op.execute("""CREATE TABLE finding_comments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        finding_id uuid NOT NULL,
        author_id uuid REFERENCES users(id) ON DELETE SET NULL,
        body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_finding_comments_finding FOREIGN KEY (organization_id, finding_id)
            REFERENCES review_findings (organization_id, id) ON DELETE CASCADE
    )""")
    op.execute("CREATE INDEX ix_finding_comments_finding ON finding_comments (organization_id, finding_id, created_at)")
    op.execute("ALTER TABLE finding_comments ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE finding_comments FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON finding_comments FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    op.execute("GRANT SELECT, INSERT ON finding_comments TO acf_app")


def downgrade() -> None:
    op.execute("DROP TABLE finding_comments")
    op.execute("DROP INDEX ix_review_findings_assignee")
    op.execute("ALTER TABLE review_findings DROP COLUMN due_date")
    op.execute("ALTER TABLE review_findings DROP COLUMN assignee_id")
