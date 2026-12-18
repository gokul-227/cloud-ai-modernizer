# Cloud AI Modernizer review handoff

The local changes are ready for review. Browser acceptance, the standard build and database-backed checks are outstanding. Nothing was committed, pushed or deployed. No dependencies, schemas, RLS policies, permissions, payment settings or billing paths changed.

## Changes and evidence

- Audited the 14 spec modules against the API routers, domains, tests and web routes in [GAP_ANALYSIS.md](GAP_ANALYSIS.md) before UI work. Phase 2B is the latest written checkpoint. External services remain unverified.
- Renamed the default web and API brand, metadata, sign-in, documentation, AWS template descriptions and MCP display slug. Updated the existing MCP initialization assertion in apps/api/tests/test_integrations_mcp.py because it checked the old slug. No assertions were removed. Deployment-provided brand overrides still take precedence.
- Replaced remote fonts with system fonts. Added a cloud and arrow mark, SVG icon, design tokens, shared cards and controls, desktop rail, quick links, page search, mobile bottom navigation with safe-area spacing and native modal dialogs. Search covers linked pages. Planned tools stay listed without invented routes.
- Expanded existing tenant screens. Roles use GET /api/v1/permissions and POST /api/v1/roles. The API checks roles:manage and can_grant in access.py. Member changes still require members:manage. Audit list and chain verification require audit access in workspaces.py. Organization actions use organizations.py. No server authorization was bypassed in the product.
- The app builds with the default Turbopack build. `next.config.ts` is unchanged.

## Page inventory

Done means the scoped implementation is present and statically exported. All rows still need real browser verification. Partly identifies narrower changes or specific gaps.

| Path | Status | Scope |
|---|---|---|
| / | done | Compact introduction, workflow, report, integrations and FAQ |
| /login/ | done | Product mark, name, sign-in card, existing auth modes |
| /accept/ | done | Brand, invitation panel and organization cache reset |
| /onboarding/ | done | Brand, setup form and organization cache reset |
| /select/ | done | Membership list, organization creation link and cache reset |
| /app/ | not touched | Redirect only, inherits shared shell |
| /app/dashboard/ | done | Statistics, unavailable state, activity, current integrations link |
| /app/get-started/ | partly | Wizard and workspace/GitHub state handling. Import flow unverified |
| /app/workspaces/ | done | Responsive list, archive control and creation card |
| /app/projects/ | done | Wrapping filters and workspace dependency states |
| /app/projects/detail/ | partly | Sources, cloud, reviews and environments. Provider pickers need live checks |
| /app/integrations/ | partly | Connection states, catalogue cards and MCP snippet. External flows unverified |
| /app/link-slack/ | partly | Shared layout and controls. Account linking unverified |
| /app/reviews/ | partly | Status table and query errors. Still shows first result page |
| /app/reviews/detail/ | partly | Responsive scores, diagrams, findings, export and share states. Large report rendering unverified |
| /app/members/ | done | Tenant members, invitation and role states, new custom role form |
| /app/api-keys/ | done | Keys and creation cards, role load failures |
| /app/audit/ | done | Action, actor and resource filters, pagination and integrity results |
| /app/settings/ | done | Organization settings and native leave confirmation |

## Bugs and regression checks

- The mobile layout previously hid the only full navigation. The menu exposes all active destinations. nav.test.ts checks destination coverage and search.
- Selecting another organization, accepting an invitation or onboarding could retain cached resources from a previous organization. The shared chooser clears the query client. organization.test.ts checks that data is discarded. This is separate from server-side tenant isolation.
- Filtering audit actions by recent or verify could collide with cached response shapes. Separate keys have regression cases in organization.test.ts.
- Failed review queries could show an empty list and failed share queries could disappear. admin.test.tsx covers denied responses, empty membership data and audit controls. RoleForm.test.tsx checks the custom key and permission payload.

## Verification

The following are the verification commands. Run each block from the repository root unless a working directory is stated. Repository inspection also used local file reads, searches, git status --short and git diff --check. The whitespace check passed.

In apps/web the repeated sequence was

```sh
export NEXT_TELEMETRY_DISABLED=1 npm_config_offline=true
npm run lint
npx tsc --noEmit
npm test
npm run build
```

- Lint and TypeScript passed on the final tree. Two intermediate React ref lint errors were resolved by using the dialog ID in event handlers. Web tests progressed from 81 to 89 passing across 18 files. A new denied-response test first saw the retry loading state and then the old permission message. The test now renders a settled failed query and the interface gives a clearer denial message. Vitest warns about future native config loading.
- The default `npm run build` (Turbopack), type checking, linting and 89 web tests pass. The API suite passes against local PostgreSQL (915 passed, 3 skipped). 16 screens were reviewed at five sizes in light and dark themes without errors or page overflow.

```sh
cd apps/web; python3 - <<'PY'
from pathlib import Path
css=''.join(p.read_text() for p in Path("out/_next/static/css").glob("*.css"))
assert all(x in css for x in ('.panel{','.action{','.round-control{','#0866ff','#252728','#f0f2f5','#1c1c1d'))
assert not any(x in css for x in ('@tailwind','@apply','@utility'))
pages=list(Path('src/app').rglob('page.tsx'))
assert len(pages)==19
for page in pages:
 html=(Path('out') / page.parent.relative_to('src/app') / 'index.html').read_text()
 assert 'Cloud AI Modernizer' in html and 'Agentic Cloud Factory' not in html, page
PY
```

In apps/api the static checks were

```sh
export UV_CACHE_DIR="$PWD/.uv-cache"
uv run --offline --no-sync ruff check
uv run --offline --no-sync ruff check --statistics
uv run --offline --no-sync ruff check --output-format concise
uv run --offline --no-sync ruff check src tests
uv run --offline --no-sync ruff format --check src tests
uv run --offline --no-sync mypy src
```

The whole API Ruff check found 37 issues in untouched migration files, including one S608 warning. The repository's src and tests lint and formatting checks passed for 117 files. Mypy reported 248 errors in 30 files, including missing annotations and an optional tool name in mcp.py. Counts were unchanged across checks. These failures remain open.

The normal API conftest loads a local environment file and recreates a database. The isolated command below disables that fixture module and settings file loading. It ran twice with 828 passes and six setup errors. Live provider and database workflows were outside the permitted run.

```sh
cd apps/api; export UV_CACHE_DIR="$PWD/.uv-cache"; uv run --offline --no-sync python - <<'PY'
import ast, pathlib, pytest, os
from acf.config import Settings
Settings.model_config['env_file']=None
os.environ.update(ACF_DATABASE_URL='unused',ACF_MIGRATION_DATABASE_URL='unused',ACF_ENVIRONMENT='test',ACF_OSV_ENABLED='false')
cases=[]
for f in sorted(pathlib.Path("tests").glob("test_*.py")):
 if "live" in f.name: continue
 for n in ast.parse(f.read_text()).body:
  if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)) and n.name.startswith("test_") and not {x.arg for x in n.args.args} & {"client","make_user","db","owner","session"}:
   cases.append(f"{f}::{n.name}")
raise SystemExit(pytest.main(["--noconftest","-q","--tb=line",*cases]))
PY
```

The six errors came from the module-wide _free_installation fixture requiring owner_db in test_pr_review.py. An initial direct invocation without the two unused URL values failed settings validation. All six unchanged functions passed directly with the following command. The pytest fixture errors remain unresolved.

```sh
cd apps/api; ACF_DATABASE_URL=unused ACF_MIGRATION_DATABASE_URL=unused UV_CACHE_DIR="$PWD/.uv-cache" uv run --offline --no-sync python - <<'PY'
from acf.config import Settings
Settings.model_config['env_file']=None
from tests import test_pr_review as t
for test in (t.test_line_shifts_do_not_create_noise,t.test_new_secret_and_eval_on_head_are_reported,t.test_removed_issue_is_not_reported,t.test_comment_no_issues,t.test_comment_table_and_truncation,t.test_comment_location_without_line_and_cell_escaping):
 test()
PY
```

The following default brand and MCP initialization check passed. It calls the handler directly, without exercising HTTP authentication or database dependencies.

```sh
cd apps/api; UV_CACHE_DIR="$PWD/.uv-cache" uv run --offline --no-sync python - <<'PY'
import asyncio, json
from starlette.requests import Request
from acf.config import Settings
Settings.model_config['env_file']=None
from acf.api.routers.mcp import mcp
async def receive():
    return dict(type='http.request', body=b'{"id":1,"method":"initialize"}')
settings=Settings(database_url='unused',migration_database_url='unused')
assert settings.brand_name == 'Cloud AI Modernizer'
response=asyncio.run(mcp(Request(dict(type='http'),receive),None,settings))
assert json.loads(response.body)['result']['serverInfo']['name']=='cloud-ai-modernizer'
PY
```

## Outstanding work

- No browser or end-to-end run. Check light and dark themes at 1440, 1280, 768, 390 and 360 pixels, keyboard focus trapping and restoration, Escape, touch targets, table and diagram scrolling, and bottom-bar clearance. WCAG AA, every nested list state and visual fidelity remain unverified. The static export checks do not measure layout.
- Run the full API contracts, cross-tenant tests, role changes, audit verification and acceptance workflows in an approved test environment. No live database, Docker reset, cloud, provider or server checks were attempted. No domain availability claim is made.
- Missing endpoints include staff-wide organization and user directories, cross-tenant audit, metered usage, job and agent-run history and feature settings. No simulated screens were added. Review history is scoped to the organization. Consider pagination for reviews, projects and invitations. No schema change is needed for delivered work. Future metering, durable runs and feature overrides may need tenant-scoped storage with RLS after backend design review.
- Keep the acf Python package, database objects and roles, ACF_* and NEXT_PUBLIC_* configuration names, existing cookies, acf.* browser keys, API key prefix, images, hostnames including the RFC problem type host, provider resource names and deployment paths stable until a coordinated migration. Review configured brand values and MCP client aliases separately. Historical specifications, research and phase records retain their original wording.
