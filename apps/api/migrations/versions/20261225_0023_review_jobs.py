"""Durable review queue (ASM-F-004): one job per review, claimed with SKIP LOCKED and a renewable lease.

Used only when ACF_REVIEW_WORKER=true; otherwise reviews keep running in the API process and this table stays
empty. Tenants can enqueue and read their own jobs; claiming, renewing and finishing go through narrow
SECURITY DEFINER functions so the worker never needs a tenant context to find work."""

from alembic import op

revision = "b0023"
down_revision = "b0022"
branch_labels = depends_on = None

# At most 3 attempts per job (claim and reap below).
CLAIM = """
#variable_conflict use_column
DECLARE
    picked public.review_jobs;
BEGIN
    SELECT * INTO picked FROM public.review_jobs
    WHERE status = 'queued' OR (status = 'running' AND lease_until < now() AND attempts < 3)
    ORDER BY created_at
    LIMIT 1
    FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    UPDATE public.review_jobs SET status = 'running', attempts = attempts + 1, worker = $1,
        lease_until = now() + make_interval(secs => $2), updated_at = now()
    WHERE id = picked.id;
    -- A re-claimed review starts again from the beginning (results are written in one final transaction).
    UPDATE public.reviews SET status = 'queued', stage = NULL
    WHERE id = picked.review_id AND status = 'running';
    id := picked.id; organization_id := picked.organization_id; review_id := picked.review_id;
    attempts := picked.attempts + 1;
    RETURN NEXT;
END
"""

# A job whose lease ran out (crashed or killed worker) too often is given up; the worker then fails the
# review under the organization's own binding (which also releases a reserved trial slot).
REAP = """
    UPDATE public.review_jobs SET status = 'failed', lease_until = NULL, worker = NULL, updated_at = now()
    WHERE status = 'running' AND lease_until < now() AND attempts >= 3
    RETURNING organization_id, review_id
"""

ADOPT = """WITH adopted AS (
    -- Queued reviews whose enqueue was lost (process stopped between commit and enqueue) get a job. Ten
    -- minutes is longer than a review waits for its Git imports (3 x 90 s) before being queued.
    INSERT INTO public.review_jobs (organization_id, review_id)
    SELECT r.organization_id, r.id FROM public.reviews r
    WHERE r.status = 'queued' AND r.created_at < now() - interval '10 minutes'
      AND r.created_at > now() - interval '1 day'
      AND NOT EXISTS (SELECT FROM public.review_jobs j WHERE j.review_id = r.id)
    ON CONFLICT (review_id) DO NOTHING
    RETURNING 1)
SELECT count(*)::integer FROM adopted
"""


def upgrade() -> None:
    op.execute("""CREATE TABLE review_jobs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        review_id uuid NOT NULL UNIQUE REFERENCES reviews(id) ON DELETE CASCADE,
        status varchar(16) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
        attempts integer NOT NULL DEFAULT 0,
        worker varchar(100),
        lease_until timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now())""")
    op.execute("CREATE INDEX review_jobs_ready ON review_jobs (created_at) WHERE status IN ('queued', 'running')")
    op.execute("ALTER TABLE review_jobs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE review_jobs FORCE ROW LEVEL SECURITY")
    op.execute("""CREATE POLICY tenant_isolation ON review_jobs FOR ALL
        USING (organization_id = acf.current_org()) WITH CHECK (organization_id = acf.current_org())""")
    op.execute("GRANT SELECT, INSERT ON review_jobs TO acf_app")
    op.execute(f"""CREATE FUNCTION acf.review_job_claim(varchar, integer)
        RETURNS TABLE (id uuid, organization_id uuid, review_id uuid, attempts integer)
        LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ {CLAIM} $$""")
    op.execute("""CREATE FUNCTION acf.review_job_renew(uuid, varchar, integer) RETURNS boolean
        LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        UPDATE public.review_jobs SET lease_until = now() + make_interval(secs => $3), updated_at = now()
        WHERE id = $1 AND worker = $2 AND status = 'running' RETURNING true $$""")
    op.execute("""CREATE FUNCTION acf.review_job_finish(uuid, varchar, boolean) RETURNS boolean
        LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
        UPDATE public.review_jobs SET lease_until = NULL, updated_at = now(),
            -- released (shutdown): back to the queue without using up an attempt
            status = CASE WHEN $3 THEN 'done' ELSE 'queued' END,
            attempts = CASE WHEN $3 THEN attempts ELSE greatest(attempts - 1, 0) END,
            worker = CASE WHEN $3 THEN worker ELSE NULL END
        WHERE id = $1 AND worker = $2 AND status = 'running' RETURNING true $$""")
    op.execute(f"""CREATE FUNCTION acf.review_job_reap() RETURNS TABLE (organization_id uuid, review_id uuid)
        LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ {REAP} $$""")
    op.execute(
        "CREATE FUNCTION acf.review_job_adopt() RETURNS integer LANGUAGE sql VOLATILE SECURITY DEFINER"
        f" SET search_path = pg_catalog, pg_temp AS $$ {ADOPT} $$"
    )
    for fn in (
        "acf.review_job_claim(varchar, integer)",
        "acf.review_job_renew(uuid, varchar, integer)",
        "acf.review_job_finish(uuid, varchar, boolean)",
        "acf.review_job_adopt()",
        "acf.review_job_reap()",
    ):
        op.execute(f"REVOKE ALL ON FUNCTION {fn} FROM PUBLIC")
        op.execute(f"GRANT EXECUTE ON FUNCTION {fn} TO acf_app")


def downgrade() -> None:
    op.execute("DROP FUNCTION acf.review_job_reap()")
    op.execute("DROP FUNCTION acf.review_job_adopt()")
    op.execute("DROP FUNCTION acf.review_job_finish(uuid, varchar, boolean)")
    op.execute("DROP FUNCTION acf.review_job_renew(uuid, varchar, integer)")
    op.execute("DROP FUNCTION acf.review_job_claim(varchar, integer)")
    op.execute("DROP TABLE review_jobs")
