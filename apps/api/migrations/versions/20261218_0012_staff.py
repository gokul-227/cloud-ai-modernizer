"""Platform administration. No tenant grants or policy changes."""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = depends_on = None


def function(name, args, result, body, language="sql", volatility="stable"):
    # All identifiers and SQL fragments here are migration constants.
    signature = f"acf.{name}({args})"
    op.execute(f"""CREATE FUNCTION {signature} RETURNS {result}
        LANGUAGE {language} {volatility} SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$ {body} $$""")
    op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION {signature} TO acf_app")


def upgrade():
    op.execute("""CREATE TABLE acf.staff (
        user_id uuid PRIMARY KEY REFERENCES public.users(id),
        role text NOT NULL CHECK(role IN ('support','admin','owner')),
        created_by uuid NOT NULL REFERENCES public.users(id),
        created_at timestamptz NOT NULL DEFAULT now(), disabled_at timestamptz)""")
    op.execute("""CREATE TABLE acf.platform_audit (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        actor uuid NOT NULL, action text NOT NULL, target text NOT NULL,
        reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 300))""")
    op.execute("""CREATE TABLE acf.suspensions (
        kind text NOT NULL CHECK(kind IN ('organizations','users')),
        target uuid NOT NULL, PRIMARY KEY(kind,target))""")
    op.execute("CREATE TABLE acf.flags (name text PRIMARY KEY, enabled boolean NOT NULL)")
    op.execute("INSERT INTO acf.flags VALUES ('new_report_links',true)")
    function("feature_enabled", "text", "boolean", "SELECT enabled FROM acf.flags WHERE name=$1")
    function(
        "suspended", "text,uuid", "boolean", "SELECT EXISTS(SELECT FROM acf.suspensions WHERE kind=$1 AND target=$2)"
    )
    function(
        "staff_role",
        "",
        "text",
        """SELECT role FROM acf.staff WHERE user_id=acf.current_user_id()
        AND disabled_at IS NULL AND NOT acf.suspended('users',user_id)""",
    )

    for name, query in READS.items():
        function(
            "staff_" + name,
            "text,uuid,integer",
            "SETOF jsonb",
            f"""
          BEGIN
            IF acf.staff_role() IS NULL THEN RETURN; END IF;
            RETURN QUERY SELECT to_jsonb(item) FROM ({query} LIMIT 21 OFFSET $3) item;
          END""",  # noqa: S608 - constant fragments; caller input is bound as $1/$2/$3
            "plpgsql",
        )
    function("staff_change", "text,uuid,text,text", "text", CHANGE, "plpgsql", "volatile")


ORG = """o.id,o.name,o.created_at,acf.suspended('organizations',o.id) suspended"""
USER = """u.id,left(u.email,1)||'***@***' AS email,acf.suspended('users',u.id) suspended"""
REVIEWS = "(SELECT count(*) FROM public.reviews r WHERE r.organization_id=o.id) reviews"
SEARCH = """ FROM public.organizations o WHERE o.deleted_at IS NULL
    AND (strpos(lower(o.name),lower($1))>0 OR o.id::text=$1) ORDER BY lower(o.name),o.id"""
READS = {
    "overview": """SELECT
      (SELECT count(*) FROM public.organizations WHERE deleted_at IS NULL) organizations,
      (SELECT count(*) FROM public.users) users,
      (SELECT count(*) FROM public.projects) projects,
      count(*) reviews,
      count(*) FILTER (WHERE status='failed' AND finished_at>=now()-interval '24 hours') failures_24h,
      count(*) FILTER (WHERE status='failed' AND finished_at>=now()-interval '30 days') failures_30d
      FROM public.reviews""",
    "organizations": f"SELECT {ORG} {SEARCH}",
    "organization": f"""SELECT {ORG},{REVIEWS},
      (SELECT count(*) FROM public.memberships WHERE organization_id=o.id) members,
      (SELECT count(*) FROM public.projects WHERE organization_id=o.id) projects,
      (SELECT jsonb_object_agg(provider,n) FROM
        (SELECT provider,count(*) n FROM public.integrations
        WHERE organization_id=o.id GROUP BY provider) types) integrations
      FROM public.organizations o WHERE o.id=$2 AND o.deleted_at IS NULL""",  # noqa: S608 - constant fragments; caller input is bound as $1/$2/$3
    "usage": f"SELECT o.id,o.name,{REVIEWS},NULL::bigint model_calls,NULL::bigint model_tokens {SEARCH}",
    "users": f"""SELECT {USER} FROM public.users u WHERE $1='' OR u.id::text=$1
      OR lower(u.email)=lower($1) ORDER BY u.id""",  # noqa: S608 - constant fragments; caller input is bound as $1/$2/$3
    "user": f"""SELECT {USER},u.last_login_at last_activity,
      (SELECT jsonb_agg(o.name ORDER BY o.name) FROM public.memberships m
       JOIN public.organizations o ON o.id=m.organization_id
       WHERE m.user_id=u.id AND o.deleted_at IS NULL) organizations
      FROM public.users u WHERE u.id=$2""",  # noqa: S608 - constant fragments; caller input is bound as $1/$2/$3
    "jobs": """SELECT r.id,o.name,r.status,r.created_at,
      round(extract(epoch FROM r.finished_at-r.started_at),2) duration_seconds,
      CASE WHEN r.status='failed' THEN 'REVIEW_FAILED' END error_code
      FROM public.reviews r JOIN public.organizations o ON o.id=r.organization_id
      WHERE $1='' OR r.status=$1 ORDER BY r.created_at DESC,r.id""",
    "flags": "SELECT name,enabled FROM acf.flags ORDER BY name",
    "operators": f"""SELECT {USER},s.role,s.disabled_at,s.created_at FROM acf.staff s
      JOIN public.users u ON u.id=s.user_id WHERE $1='' OR s.role=$1 OR u.id::text=$1
      ORDER BY s.created_at DESC,u.id""",  # noqa: S608 - constant fragments; caller input is bound as $1/$2/$3
    "audit": """SELECT id,actor,action,target,reason,occurred_at FROM acf.platform_audit
      WHERE $1='' OR strpos(action,$1)>0 OR actor::text=$1 OR target=$1 ORDER BY id DESC""",
}

CHANGE = """
DECLARE
    caller uuid := acf.current_user_id();
    level_name text;
    result text := 'ok';
    event_name text := $1 || '.' || $3;
BEGIN
    -- Serialise staff changes, including concurrent owner removals.
    LOCK TABLE acf.staff IN SHARE ROW EXCLUSIVE MODE;
    level_name := acf.staff_role();
    IF level_name IS NULL THEN RETURN 'denied'; END IF;
    IF $1 IN ('users','operators','email') AND NOT EXISTS
        (SELECT FROM public.users WHERE id=$2) THEN RETURN 'missing'; END IF;
    IF $1='email' AND $3='reveal' THEN
        SELECT email INTO result FROM public.users WHERE id=$2;
    ELSIF $1='operators' AND level_name='owner' AND caller<>$2 THEN
        IF $3='disable' THEN
            UPDATE acf.staff SET disabled_at=now() WHERE user_id=$2 AND disabled_at IS NULL;
            IF NOT FOUND THEN RETURN 'missing'; END IF;
        ELSIF $3 IN ('support','admin','owner') THEN
            IF acf.suspended('users',$2) OR EXISTS (
                SELECT FROM public.users u WHERE u.id=$2 AND
                  (u.external_subject LIKE 'demo|%' OR (u.external_subject LIKE 'dev|%' AND NOT EXISTS
                   (SELECT FROM public.users a WHERE a.id=caller AND a.external_subject LIKE 'dev|%')))
            ) THEN RETURN 'denied'; END IF;
            INSERT INTO acf.staff(user_id,role,created_by) VALUES($2,$3,caller)
            ON CONFLICT(user_id) DO UPDATE SET role=excluded.role,disabled_at=NULL;
        ELSE RETURN 'denied'; END IF;
    ELSIF $1='new_report_links' AND level_name IN ('admin','owner') AND $3 IN ('on','off') THEN
        UPDATE acf.flags SET enabled=($3='on') WHERE name=$1;
        IF NOT FOUND THEN RETURN 'missing'; END IF;
    ELSIF $1 IN ('users','organizations') AND level_name IN ('admin','owner')
        AND $3 IN ('suspend','restore') THEN
        IF $1='organizations' AND NOT EXISTS
          (SELECT FROM public.organizations WHERE id=$2 AND deleted_at IS NULL) THEN RETURN 'missing'; END IF;
        IF $1='users' AND (caller=$2 OR (level_name<>'owner' AND EXISTS
          (SELECT FROM acf.staff WHERE user_id=$2 AND disabled_at IS NULL))) THEN RETURN 'denied'; END IF;
        IF $3='suspend' THEN
            INSERT INTO acf.suspensions VALUES($1,$2) ON CONFLICT DO NOTHING;
        ELSE
            DELETE FROM acf.suspensions WHERE kind=$1 AND target=$2;
        END IF;
    ELSE RETURN 'denied'; END IF;
    IF NOT EXISTS (SELECT FROM acf.staff WHERE role='owner' AND disabled_at IS NULL
                   AND NOT acf.suspended('users',user_id)) THEN
        RAISE EXCEPTION 'Last active owner' USING ERRCODE='check_violation';
    END IF;
    INSERT INTO acf.platform_audit(actor,action,target,reason)
        VALUES(caller,event_name,coalesce($2::text,$1),$4);
    RETURN result;
END
"""


def downgrade():
    raise RuntimeError("Forward only. Preserve staff and platform audit history.")
