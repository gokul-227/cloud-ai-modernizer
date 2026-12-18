# Admin redesign verification

December 19, 2026. Changes are local to the web app. No API, permission, SQL, database, billing, dependency or deployment changes. No schema changes needed.

## Page status

Done means the interface changes are implemented. Browser acceptance and the standard production build remain open across both surfaces.

| Page | Status | Changes |
| --- | --- | --- |
| Staff overview | Done | Six live count tiles and separate panels for failures, newest organisations and platform events. Each can fail or refresh independently. |
| Staff organisations | Done | Name or ID search, status filter, paging, details with counts, integrations and reason-required status actions. |
| Staff users | Done | Exact email or ID search by POST, masked addresses, status filter, membership and activity panel, existing reason-required reveal, status and staff access actions. |
| Staff review jobs | Done | Server status filters, search by name, ID or error on the current page, dates and durations. |
| Staff usage | Done | Organisation search and review activity filters. Missing usage remains distinct from zero. |
| Staff feature flags | Done | Compact status row and existing confirmation for new report links. |
| Staff access | Done | Role or ID search, access filters and owner-only staff changes. |
| Staff platform audit | Done | Search, local date filters, actor, target, reason and event time. |
| Billing | Not touched | Planned. |
| Members & roles | Done | Invite form above the searchable member list, pending invitations, role changes, removal and role creation. |
| API keys | Done | Create form, one-time reveal with Hide key, search, expiry at last fetch and revocation. |
| Audit log | Done | Three filters, clear action, expandable event details, existing integrity check and cursor paging. |
| Integrations | Done | Connected accounts, flexible catalogue groups, project link from empty state and MCP setup below the catalogue. |
| Settings | Done | Full-width general form and separate leave and delete cards side by side on larger screens. |
| Workspaces | Done | Creation above the list, archive controls and paging retained. |
| Slack linking | Done | Compact confirmation layout and return link to integrations. |
| Sign-in and other customer pages | Not touched | Existing branded sign-in retained. Shared components and app layout may affect presentation. |

The customer rail groups admin sections first on admin routes. Staff detail links preserve the mounted list and use a native modal panel on desktop and a sheet on phones. Shared responsive tables switch to labelled rows in narrow containers. Existing theme tokens, navigation, staff session checks and confirmation forms are reused.

## Commands and outcomes

Run from `apps/web` except the repository checks. Repeated commands are listed once.

| Command | Outcome |
| --- | --- |
| `npm run typecheck` | Passed after both areas and on final run. |
| `npm run lint` | Passed after both areas. A later expiry change triggered React purity lint. Switched to the query update timestamp and passed again. |
| `npm test` | Final run passed 102 tests in 20 files. Vite warned about future native config loading. |
| `NEXT_TELEMETRY_DISABLED=1 npm run build` | Failed twice. Turbopack cannot resolve Next.js through the existing node_modules symlink outside its filesystem root. |
| `ls -ld node_modules` | Confirmed symlink. No dependency or configuration changes made. |
| `NEXT_TELEMETRY_DISABLED=1 npm run build -- --webpack` | Exported 24 pages. Plain webpack left raw Tailwind directives in CSS. The isolated fallback below passed with compiled styles. |
| `git diff --check` | Found and fixed a whitespace issue in Workspaces. Final check passed. |
| `git status --short` | Reviewed changes. No commits. |

The first staff run had two failures. Updated fixtures to include the organisation name and the separate search response behind a detail panel. No assertions were removed or weakened. Added checks for alphabetical directory paging, filters with an empty page and the API key lifecycle. The new revoke test initially checked before the asynchronous request ran. It now waits for the refreshed empty list before checking the DELETE request.

### Fallback verification

Ran this isolated check from `apps/web` using the installed compiler. It passed, including the CSS checks. Copied the resulting static files into the ignored local output with `cp -R .admin-check.tXcxuc/out/. out/` and removed the temporary copy with `rm -r .admin-check.tXcxuc`.

```sh
set -e
check=$(mktemp -d .admin-check.XXXXXX)
cp -R src package.json next.config.ts tsconfig.json "$check/"
if test -d public; then cp -R public "$check/"; fi
cd "$check"
node <<'JS'
const fs = require("node:fs");
const path = require("node:path");
const {compile} = require("@tailwindcss/node");
const {Scanner} = require("@tailwindcss/oxide");
(async () => {
 const base = path.resolve("src/app");
 const compiler = await compile(fs.readFileSync("src/app/globals.css","utf8"), {base,onDependency(){}});
 const candidates = new Scanner({sources:[{base:path.resolve("src"),pattern:"**/*.{tsx,ts}",negated:false}]}).scan();
 const css = compiler.build(candidates);
 for(const key of [".admin-table",".detail-panel","@container",".panel",".action",".flex {"]) if (!css.includes(key)) throw Error(key);
 if(css.includes("@apply")) throw Error("uncompiled");
 fs.writeFileSync("src/app/globals.css",css);
})();
JS
NEXT_TELEMETRY_DISABLED=1 npm run build -- --webpack
rg -q '\.admin-table' out/_next/static/css && rg -q '\.detail-panel' out/_next/static/css && ! rg -q '@apply|@theme' out/_next/static/css || exit 1
echo "$check verified"
```

## Limitations and follow-ups

- Recheck the standard build in a checkout with local dependencies. The webpack export does not verify Turbopack.
- No browser or device acceptance run. Check light and dark themes, keyboard focus trapping and restoration, contrast, bottom bar clearance and horizontal overflow at 1440, 1280, 768, 390 and 360 pixels. WCAG AA has not been independently verified.
- No server, provider, Postgres, API contract, tenant isolation or live workflow tests were run. Web interaction tests use test-only responses.
- The API orders organisations alphabetically. The overview reads pages sequentially and keeps the five newest by creation time. Large directories will cost more requests. Consider a server-side newest-first option in a future API task.
- Staff filters marked On this page and job text search only cover loaded rows. Server searches and job status apply across pages. The organisation endpoint exposes counts, not a member directory. User details show the memberships and activity the API returns.

## Browser check after the Codex work

Checked with headless Chromium against the local API and database at 1440, 1280, 768, 390 and 360 pixels, with light and dark themes at 1440 and 390. No sideways scrolling and no console errors on any staff or organisation admin page.

Fixed: buttons split words ("Sear ch", "Delet e"), the roles table was unreadable, pale blue buttons were white in the dark theme, phone rows were very long, raw keys were shown as labels, and Escape in a confirmation also closed the staff detail panel. Focus returns to the opening link or button.
