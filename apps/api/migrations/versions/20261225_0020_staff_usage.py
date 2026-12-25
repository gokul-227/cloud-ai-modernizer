"""Staff console usage view: real AI call and token counts per organization from the ai_usage ledger."""

from alembic import op

revision = "b0020"
down_revision = "b0019"
branch_labels = depends_on = None

SEARCH = """ FROM public.organizations o WHERE o.deleted_at IS NULL
    AND (strpos(lower(o.name),lower($1))>0 OR o.id::text=$1) ORDER BY lower(o.name),o.id"""
USAGE = f"""SELECT o.id,o.name,
      (SELECT count(*) FROM public.reviews r WHERE r.organization_id=o.id) reviews,
      (SELECT count(*) FROM public.ai_usage a WHERE a.organization_id=o.id
         AND a.created_at>=date_trunc('month',now())) model_calls,
      (SELECT coalesce(sum(a.tokens_in+a.tokens_out),0) FROM public.ai_usage a WHERE a.organization_id=o.id
         AND a.created_at>=date_trunc('month',now())) model_tokens,
      (SELECT count(*) FROM public.ai_usage a WHERE a.organization_id=o.id AND a.platform
         AND a.created_at>=date_trunc('month',now())) platform_calls
      {SEARCH}"""  # noqa: S608 - constant fragments; caller input is bound as $1/$2/$3
PREVIOUS = f"SELECT o.id,o.name,(SELECT count(*) FROM public.reviews r WHERE r.organization_id=o.id) reviews,NULL::bigint model_calls,NULL::bigint model_tokens {SEARCH}"  # noqa: E501,S608


def replace(query: str) -> None:
    # Same signature, owner and grants as revision 0012; only the body changes.
    op.execute(f"""CREATE OR REPLACE FUNCTION acf.staff_usage(text,uuid,integer) RETURNS SETOF jsonb
        LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$ BEGIN
            IF acf.staff_role() IS NULL THEN RETURN; END IF;
            RETURN QUERY SELECT to_jsonb(item) FROM ({query} LIMIT 21 OFFSET $3) item;
        END $$""")  # noqa: S608 - constant fragments


def upgrade() -> None:
    replace(USAGE)


def downgrade() -> None:
    replace(PREVIOUS)
