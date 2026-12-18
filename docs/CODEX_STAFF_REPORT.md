# Cloud AI Modernizer staff handoff

Local changes only. No commit, push, deployment, external service, database operation, dependency change or billing change. **Do not deploy the local webpack export.** PostgreSQL and browser verification remain open.

## Changes

- Added one forward-only revision, 0012 after 0011. It creates platform staff, suspensions, audit and flags plus fixed database functions. Existing tenant policies, tables and data are unchanged. See [the security decision and bootstrap command](adr/0012-platform-staff.md) and scripts/bootstrap-staff.sql. Neither was run.
- Added 15 OpenAPI paths under /api/v1/staff including shared directory paths. FastAPI generates schemas at runtime. Staff are independent of tenant roles. Unauthorised requests return 404. Staff with insufficient authority receive 403. Support may reveal individual emails with a reason. Admin manages suspensions and the sharing flag. Only owners manage staff. Access and writes are checked again in SQL.
- Common identity and tenant binding now refuses suspended principals. The customer me response exposes a boolean for navigation. Existing report export, link access and revocation remain available when creation is paused. The shared error component preserves suspension and sharing messages.
- Added an independent static staff shell with hash navigation, theme control, phone tabs, native dialogs, reasons, paging, filters and list states. Staff queries omit the selected tenant header. The API controls access. Updated GAP_ANALYSIS.md.
- Added API contract tests, a PostgreSQL matrix and review-sharing workflow using existing fixtures, and ten web tests. No existing tests were removed, weakened or changed.

## Page status

Done means implemented locally. All staff sections still need real database and browser acceptance.

| Page | Status | Scope |
| --- | --- | --- |
| /staff/ and #overview | done | Staff gate, summary and failure windows |
| #organizations and #organizations/{id} | done | Search, detail, counts, integration types, suspend and restore |
| #users and #users/{id} | partly | Exact email or ID search, memberships, status, last activity, reveal and staff assignment. True last sign-in unavailable |
| #jobs | done | Filter, duration and safe failure category. No safe general retry in the engine |
| #usage | partly | Review counts. Model calls and tokens show “Not recorded” |
| #flags | done | New report links control |
| #operators | done | Staff filter, assign, change, disable and re-enable |
| #audit | done | Platform events searchable by actor ID, target or action |
| Billing | not touched | Planned label only |
| /select/ | done | Staff entry including users with no organisation |
| /app/ shared layout | done | Staff-only navigation |
| /, /accept/, /login/, /onboarding/ | not touched | Existing sign-in flows |
| /app/, /app/dashboard/, /app/get-started/, /app/projects/, /app/projects/detail/, /app/workspaces/ | not touched | Page bodies unchanged |
| /app/reviews/, /app/reviews/detail/, /app/integrations/, /app/link-slack/ | not touched | Page bodies unchanged |
| /app/api-keys/, /app/audit/, /app/members/, /app/settings/ | not touched | Page bodies unchanged |

## Verification commands and results

Repository inspection used local reads, rg, find, git status --short and git diff. git diff --check passed. Repeated verification commands are listed once. No environment files were loaded for API tests. The standard tests/conftest.py reads a development environment file and resets a database, so only independent suites ran with --noconftest.

From apps/api

```sh
.venv/bin/ruff check src tests
.venv/bin/ruff format --check src tests
.venv/bin/mypy src/acf/{errors,api/{deps,routers/{staff,reports,organizations}},main,domains/platform/service}.py
.venv/bin/mypy src
.venv/bin/python -m py_compile migrations/versions/*0012* tests/test_staff.py
.venv/bin/pytest --noconftest -q -p no:logging tests/test_staff_unit.py --tb=short
.venv/bin/pytest --noconftest -q -p no:logging tests/test_staff_unit.py tests/test_review_{analyzers,arch_code,postprocess}.py --tb=short
.venv/bin/pytest --noconftest -q -p no:logging tests/test_staff_unit.py $(rg --files-without-match 'get_settings|client,|make_user|Settings\(' tests/test_review*.py) --tb=short
```

Ruff passed after formatting and import fixes. All seven changed source files passed mypy. Full mypy **failed with 247 errors in 29 other files** including existing untyped review and integration handlers. Initial checks also found a staff service Any return and a missing organisation handler annotation, both fixed. Python compilation passed. The isolated runs passed 8, 31 and 770 tests respectively, with overlap. Seven early contract cases failed on a path count of 14. Adding the POST search path for keeping email out of URLs brought the contract to 15. Isolated contract tests substitute the database service. They do not prove SQL behaviour.

From apps/web

```sh
npm run typecheck
npm run lint
npm test
NEXT_TELEMETRY_DISABLED=1 npm run build
NEXT_TELEMETRY_DISABLED=1 npm run build -- --webpack
rg -o '@utility|@apply|\.action\b|\.round-control|@tailwind' out/_next/static/css/* | sort | uniq -c
```

TypeScript and lint passed. Vitest passed 99 tests in 19 files, with a future native config loading warning. The new reveal test initially selected the wrong dialog after header search was added. It now targets the reason form. Turbopack **failed** when the sandbox denied a local port bind during CSS compilation. Webpack generated all 24 static outputs including /staff but left Tailwind directives in the CSS. Its output cannot verify styling. A separate local Tailwind check passed after adding the scanner's required negated field.

```sh
node --input-type=module <<'JS'
import {compile} from '@tailwindcss/node';
import {Scanner} from '@tailwindcss/oxide';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const compiler=await compile(readFileSync('src/app/globals.css','utf8'),{base:process.cwd(),onDependency(){}});
const css=compiler.build(new Scanner({sources:[{base:process.cwd()+'/src',pattern:'**/*.{tsx,ts}',negated:false}]}).scan());
for(const token of ['.round-control','.panel','.action','env(safe-area-inset-bottom)','#0866ff','#252728']) assert(css.includes(token),token);
assert(!/@apply|@utility|@tailwind/.test(css));
assert(readFileSync('out/staff/index.html','utf8').includes('Cloud AI Modernizer'));
JS
```

## Remaining work and risks

1. Claude must review and verify migration 0012, the function owner's access under FORCE RLS, grants, bootstrap first and repeated execution, the full PostgreSQL suite including tests/test_staff.py, tenant isolation, concurrent owner changes and transactional audit rollback. No destructive test fixture, migration, bootstrap or live validation ran here.
2. The existing browser login only issues development or demo sessions. Neither is accepted for staff outside isolated tests. Production staff need a trusted WorkOS session. Browser acquisition of that session is still missing. No identity provider calls were made.
3. Run the normal Turbopack export in an approved environment. Check the real workflows, both themes, focus restoration, Escape, touch targets, contrast and overflow at 1440, 1280, 768, 390 and 360 pixels. No browser E2E or WCAG sign-off.
4. The engine stores raw error text, so all failed jobs use REVIEW_FAILED. The existing authentication resolver updates last_login_at on every request. Separate sign-in events and durable model usage records would require later design and potentially further schema work. Check interruption and recovery of background jobs when suspending tenants. No billing work or additional migrations were added.

## Review and verification (2026-12-18)

- Migration 0012 applied to the local development database. Full API suite on PostgreSQL: 925 passed, 3 skipped. The staff matrix test now checks only successful staff responses for sensitive fields (error bodies are the standard problem document, which always has a `code`).
- Web: typecheck, lint, 99 tests and the static build pass.
- Browser, local only, API in test mode (development tokens are refused for staff outside tests, by design): every staff page (overview, organisations, users, review jobs, usage, flags, staff access, audit) loads with HTTP 200 for an owner at 1440 px and 390 px; emails are masked until revealed with a reason.
- Not run anywhere but locally. Production needs WorkOS sign-in and the one-time `scripts/bootstrap-staff.sql`.
