# Platform staff administration

Proposed for migration 0012. PostgreSQL execution and identity provider acceptance are pending.

## Identity and bootstrap

Use an existing WorkOS identity. Verify the person's application UUID against the trusted provider subject independently. The account must have authenticated with the API at least once. After migration, an authorised operator on the server uses the existing secure migration connection configured for psql. From the repository root run

```sh
psql -X -f scripts/bootstrap-staff.sql
```

Check the selected database and role before running. Enter the application UUID at the prompt. No credentials or identifiers belong in the repository. The command locks the staff table, requires it to be empty, rejects suspended and local identities, and writes the owner and audit event together. The initial owner is their own creator and audit actor. Subsequent access is managed through Staff → Users → View details → Manage staff access. Maintain a second verified owner for recovery. There is no bootstrap route or default user.

Normal staff requests use the existing signed human bearer session. Self-issued development credentials are accepted only in the isolated test environment. Demo deployments, demo subjects and organisation keys including MCP keys cannot enter. Staff status comes exclusively from acf.staff. Tenant permissions, invitations, user profile flags, organisation headers and custom roles grant no platform authority. The static export holds no staff data. The existing browser login still lacks a WorkOS session acquisition flow. Verify that integration before rollout.

## Authority

| Who | Allowed operations |
| --- | --- |
| Support | Read directories, summary, review metadata, usage, flags, staff and audit. Reveal one email with a reason. |
| Admin | Support actions plus suspend and restore organisations and non-staff accounts, and control new report links. |
| Owner | Admin actions plus manage other staff and suspend or restore other staff accounts. |

The API checks each request. The mutation function locks and rechecks the actor before changes. Self-management is refused. Owner demotion, disable and suspension share the lock and enforce an active owner. The transaction records actor, action including new value, target, reason and time before a response can leave the API. There are no application table grants or audit edit functions. Database administrators remain trusted. Keep reasons free of customer information.

## Data boundary

Platform records live in the acf schema and have no tenant ownership. Suspensions are platform decisions keyed by resource kind and UUID. No existing columns, RLS policies or grants change. The normal application role remains subject to RLS. As for the existing identity helpers, the trusted function owner must be able to read the required tables under FORCE RLS. Verify this in the deployment. Never grant that privilege to acf_app.

Each projection is a fixed SECURITY DEFINER function with qualified tables, pg_catalog then pg_temp as the search path and no PUBLIC execution. The app binds the authenticated user transaction-locally. Database sessions and these context settings must remain inaccessible to clients. Functions check active staff, accept bound filter values and return only explicit columns. API response schemas also constrain output. Masking occurs in SQL. Email lookup uses exact matches. The UI sends it in a POST body. Reveals are uncached and excluded from audit payloads. Raw review errors are replaced with REVIEW_FAILED. The two small helpers for suspension and flag checks return booleans.

The shared context binder checks suspensions for user, organisation, API key, share and integration access. Members can still use other organisations. Suspension preserves memberships and customer records. It does not recall responses or cancel work already executing. Background processes that bind again may stop. Check interrupted work during restoration. A suspended staff account loses platform access. Disabling staff alone preserves tenant access.

## API and measurement

FastAPI serves the staff tag in /api/v1/openapi.json. Under /api/v1/staff use GET me, overview, organizations, users, jobs, usage, flags, operators and audit. Lists use page from 1, 20 results and a more indicator. The q filter accepts organisation name or ID, exact job status, staff role or ID, or audit action fragment, actor ID or target. POST users/search accepts q and page. GET users/{id} and organizations/{id} return details. POST the corresponding status path ending in /status with suspend or restore. POST users/{id}/reveal, operators/{id} or flags/new_report_links for the other actions. Supply reason and, except for reveal, value. Flag values are on and off. Staff values are support, admin, owner and disable.

Organisation lists exclude soft-deleted organisations. Overview counts stored projects and review jobs, including queued jobs. Failure windows use finish time. Usage counts reviews per listed organisation. Model calls and token totals lack durable counters. The existing last_login_at changes on every bearer authentication, so the interface calls it last activity. No general safe failed-job retry exists. The flag defaults on and affects creation of new report links only. Billing remains planned.
