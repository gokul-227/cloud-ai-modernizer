"""Provision a person once even when their first requests arrive at the same time.

Two parallel first requests both missed the lookup and the second insert failed on the unique subject.
The insert now yields to the row the other request created; an email already used by another sign-in
still raises a unique violation, as before.
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = depends_on = None

_SIGNATURE = """CREATE OR REPLACE FUNCTION acf.resolve_user(p_subject text, p_email text, p_name text)
    RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$"""

NEW = """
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

OLD = """
    DECLARE v_id uuid;
    BEGIN
      SELECT id INTO v_id FROM users WHERE external_subject = p_subject;
      IF v_id IS NULL THEN
        INSERT INTO users (id, external_subject, email, display_name, is_platform_admin, mfa_enabled)
        VALUES (gen_random_uuid(), p_subject, lower(p_email), p_name, false, false)
        RETURNING id INTO v_id;
      END IF;
      UPDATE users SET last_login_at = now() WHERE id = v_id;
      RETURN v_id;
    END $$"""


def upgrade() -> None:
    op.execute(_SIGNATURE + NEW)


def downgrade() -> None:
    op.execute(_SIGNATURE + OLD)
