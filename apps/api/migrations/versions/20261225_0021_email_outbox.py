"""Transactional email outbox (sent only when a provider is configured) and the review-ready preference."""

from alembic import op

revision = "b0021"
down_revision = "b0020"
branch_labels = depends_on = None

CLAIM = """
    UPDATE public.email_outbox o SET status = 'sending', attempts = o.attempts + 1,
           lease_until = now() + interval '2 minutes'
    WHERE o.id IN (
      SELECT id FROM public.email_outbox
      WHERE (status = 'pending' AND next_attempt_at <= now()) OR (status = 'sending' AND lease_until < now())
      ORDER BY created_at LIMIT greatest(1, least($1, 50))
      FOR UPDATE SKIP LOCKED)
    RETURNING o.id, o.kind, o.to_email, o.subject, o.body_text, o.attempts
"""

DONE = """
    UPDATE public.email_outbox SET
      status = CASE WHEN $2 THEN 'sent' WHEN attempts >= 5 THEN 'failed' ELSE 'pending' END,
      sent_at = CASE WHEN $2 THEN now() END,
      next_attempt_at = now() + make_interval(mins => least(60, 2 ^ attempts)::int),
      last_error = CASE WHEN $2 THEN NULL ELSE left($3, 200) END,
      -- Once delivered or given up, keep no address or body (the body may carry an invitation link).
      to_email = CASE WHEN $2 OR attempts >= 5 THEN NULL ELSE to_email END,
      body_text = CASE WHEN $2 OR attempts >= 5 THEN '' ELSE body_text END,
      lease_until = NULL
    WHERE id = $1 AND status = 'sending'
"""


def definer(signature: str, result: str, body: str) -> None:
    op.execute(f"""CREATE FUNCTION acf.{signature} RETURNS {result}
        LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ {body} $$""")
    op.execute(f"REVOKE ALL ON FUNCTION acf.{signature} FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION acf.{signature} TO acf_app")


def upgrade() -> None:
    op.execute("""CREATE TABLE email_outbox (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        kind varchar(40) NOT NULL CHECK (kind IN ('invitation', 'review_ready')),
        to_email varchar(320),
        subject varchar(200) NOT NULL,
        body_text text NOT NULL CHECK (length(body_text) <= 8000),
        status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
        attempts integer NOT NULL DEFAULT 0,
        next_attempt_at timestamptz NOT NULL DEFAULT now(),
        lease_until timestamptz,
        last_error varchar(200),
        created_at timestamptz NOT NULL DEFAULT now(),
        sent_at timestamptz)""")
    op.execute("CREATE INDEX ix_email_outbox_due ON email_outbox (status, next_attempt_at)")
    op.execute("ALTER TABLE email_outbox ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE email_outbox FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON email_outbox FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    # Tenants can only enqueue; reading and sending go through the two functions below (the sender).
    op.execute("GRANT INSERT ON email_outbox TO acf_app")
    definer(
        "email_claim(integer)",
        "TABLE(id uuid, kind varchar, to_email varchar, subject varchar, body_text text, attempts integer)",
        CLAIM,
    )
    definer("email_done(uuid, boolean, text)", "void", DONE)
    op.execute("ALTER TABLE users ADD COLUMN notify_review_ready boolean NOT NULL DEFAULT false")


def downgrade() -> None:
    op.execute("ALTER TABLE users DROP COLUMN notify_review_ready")
    op.execute("DROP FUNCTION acf.email_done(uuid, boolean, text)")
    op.execute("DROP FUNCTION acf.email_claim(integer)")
    op.execute("DROP TABLE email_outbox")
