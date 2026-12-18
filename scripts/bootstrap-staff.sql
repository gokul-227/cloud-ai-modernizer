-- Run once through psql with the migration identity, after verifying the user.
\set ON_ERROR_STOP on
\prompt 'Verified identity provider user UUID in this application: ' operator_id
BEGIN;
LOCK TABLE acf.staff IN SHARE ROW EXCLUSIVE MODE;
WITH first_owner AS (
    INSERT INTO acf.staff(user_id,role,created_by)
    SELECT id,'owner',id FROM public.users
    WHERE id=:'operator_id'::uuid
      AND external_subject NOT LIKE 'demo|%' AND external_subject NOT LIKE 'dev|%'
      AND NOT acf.suspended('users',id)
      AND NOT EXISTS (SELECT FROM acf.staff)
    RETURNING user_id
)
INSERT INTO acf.platform_audit(actor,action,target,reason)
SELECT user_id,'operators.bootstrap',user_id::text,'One-time server bootstrap'
FROM first_owner;
\if :ROW_COUNT
    COMMIT;
    \echo 'First owner created.'
\else
    ROLLBACK;
    \echo 'No change. Check user eligibility and whether staff already exist.'
    \quit
\endif
