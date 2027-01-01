"""Coalesce login activity writes within one second of a parallel page load.

Revision ID: b0030
Revises: b0029
"""

from alembic import op

revision = "b0030"
down_revision = "b0029"
branch_labels = depends_on = None

_SIGNATURE = """CREATE OR REPLACE FUNCTION acf.resolve_user(p_subject text, p_email text, p_name text)
    RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$"""

OLD = """
    DECLARE v_id uuid;
    BEGIN
      SELECT id INTO v_id FROM users WHERE external_subject = p_subject;
      IF v_id IS NULL THEN
        INSERT INTO users (id, external_subject, email, display_name, is_platform_admin, mfa_enabled)
        VALUES (gen_random_uuid(), p_subject, lower(p_email), p_name, false, false)
        ON CONFLICT DO NOTHING
        RETURNING id INTO v_id;
        IF v_id IS NULL THEN
          SELECT id INTO v_id FROM users WHERE external_subject = p_subject;
        END IF;
        IF v_id IS NULL THEN  -- the email belongs to another sign-in: refuse as before
          RAISE unique_violation USING MESSAGE = 'email already linked to another sign-in';
        END IF;
      END IF;
      UPDATE users SET last_login_at = now() WHERE id = v_id;
      RETURN v_id;
    END $$"""

NEW = OLD.replace(
    "WHERE id = v_id;",
    "WHERE id = v_id AND (last_login_at IS NULL OR last_login_at < now() - interval '1 second');",
)


def upgrade() -> None:
    op.execute(_SIGNATURE + NEW)


def downgrade() -> None:
    op.execute(_SIGNATURE + OLD)
