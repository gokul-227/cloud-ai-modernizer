# v4 route matrix — AI Software Modernizer

Static export (Next.js 16, `trailingSlash`). Detail pages take `?id=`; review and staff sections live in the URL hash.
Roles: **anon** = signed out; **member** = any organization member (pages filter by permission); **perm:X** = needs that tenant permission; **staff** = platform staff (`acf.staff`), staff console at `/staff/` (also served on the admin host).

Status values: todo / in-progress / done. "Resp." = after-screenshots looked at and defects fixed (all seven widths 360–1920 for the major routes: landing, pricing, a guide, dashboard, project detail, review detail; every other route at 1440, and phone width for the projects, members and audit lists). "A11y" = automated axe check; not run, because browser automation outside the shared Chrome tab is not allowed in this program (see PROGRESS.md "Not run"). Tests = vitest files covering the route.

## Public and marketing

| URL | Role | Purpose | Current UX problems (before) | v4 design | Status | Resp. | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| `/` | anon | Landing | Blue/violet gradients, rainbow icon tiles everywhere, illustration instead of product, bottom tab bar on public site | Compact top nav, dense hero with real report preview, capability sections, honest pricing teaser, FAQ, legal footer | done | checked | axe not run
| `/product/` | anon | Product overview | Gradient header panels, decorative borders | Article layout with left section nav, capability list | done | checked | axe not run
| `/product/repository-intelligence/` | anon | Capability page | Same as above | Shared capability article template | done | checked | axe not run
| `/product/code-review/` | anon | Capability page | Same | Same | done | checked | axe not run
| `/product/migration-plans/` | anon | Capability page | Same | Same | done | checked | axe not run
| `/product/data-pipelines/` | anon | Capability page | Same | Same | done | checked | axe not run
| `/product/integrations/` | anon | Integration status | Same | Same, status chips (available / later) | done | checked | axe not run
| `/product/bring-your-own-ai-key/` | anon | BYOK explainer | Same | Same | done | checked | axe not run
| `/guides/` | anon | Guide index | Decorative covers with gradients | Dense list/grid of guides with category chips | done | checked | axe not run
| `/guides/<slug>/` (13: angularjs-to-angular-or-react, assessing-a-legacy-codebase, cobol-modernisation, dependency-and-vulnerability-triage, dotnet-framework-to-dotnet-checklist, java-8-to-17-checklist, java-8-to-21, jquery-to-modern-javascript, modernising-etl-data-pipelines, on-premises-to-cloud, python-2-to-3-checklist, strangler-fig-migration, writing-a-migration-plan) | anon | Long-form guide | Rainbow first-column table colouring, gradient headings | Article with sticky table of contents, plain tables | done | checked | axe not run
| `/pricing/` | anon | Plans | Gradient CTA | Plan table: Free during launch + future paid plans marked "later"; no payment | done | checked | axe not run
| `/security/` | anon | Security controls | Gradient header | Article template, control list | done | checked | axe not run
| `/faq/` | anon | FAQ | Gradient header | Grouped accordions | done | checked | axe not run
| `/quick-scan/` | anon | In-browser legacy scan (no sign-in) | Generic panel | Upload card + results table | done | checked | axe not run
| `/terms/` `/privacy/` `/legal/` | anon | Legal | Gradient hero article | Plain legal article; `/legal/` now shows the imprint with its canonical at `/impressum/` | done | checked | axe not run
| `/impressum/` | anon | Imprint (operator name, contact email only) | Missing | Plain legal article, linked from every footer | done | checked (390 dark, 1440) | vitest impressum.test.tsx; axe not run
| `/.well-known/security.txt` | anon | RFC 9116 security contact | Missing | Static text file (Contact, Expires 2027-12-24, Preferred-Languages, Canonical, Policy), linked from footers and the imprint | done | n/a | vitest impressum.test.tsx
| `/<unknown>/` (404) | anon | Not found | Emoji cloud, gradient | Plain error page with search/links | done | checked | axe not run
| `/share-cards/<file>` | anon | OG image route | n/a (image) | Brand colour only | done | n/a | n/a | — |
| `/robots.txt` `/sitemap.xml` `/manifest.webmanifest` | anon | Crawlers / PWA | — | Brand name and teal theme | done | n/a | n/a | brand.test.tsx |

## Sign-in and onboarding

| URL | Role | Purpose | Current UX problems | v4 design | Status | Resp. | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| `/login/` | anon | Sign in (dev / demo passcode / WorkOS) | Gradient hero + illustration, full public shell | Facebook-style split: left brand + value line, right white form card | done | checked | axe not run
| `/accept/` | anon/member | Accept invitation | Generic panel | Centred card on app background | done | checked | axe not run
| `/select/` | member | Choose organization | Plain list | Account chooser card list | done | checked | axe not run
| `/onboarding/` | member (no org) | Create organization | Generic | Centred form card | done | checked | axe not run
| `/onboarding/first/` | member | First project prompt | Generic | Centred card | done | checked | axe not run

## Signed-in app (`/app/*`)

| URL | Role | Purpose | Current UX problems | v4 design | Status | Resp. | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| shell (all `/app/*`) | member | Navigation | Gradient icon tiles, search only as dialog, theme/sign-out as loose buttons, left rail duplicates top tabs and lists "coming later" items | 56px top bar: logo, pill search with results popover, 5 centre tabs, Create menu + account menu; contextual left rail per section; mobile 48px bar + bottom tabs | done | checked | axe not run
| `/app/` | member | Redirect to dashboard | Gradient splash | Plain loading state | done | checked | axe not run
| `/app/dashboard/` | member | Organization home | Gradient stat tiles | Work-page: recent reviews table, severity totals from API, right rail with next steps | done | checked | axe not run
| `/app/get-started/` | member | First-run checklist | Gradient tiles | Checklist list rows with real completion state | done | checked | axe not run
| `/app/projects/` | member | Project list | Card-ish table | Dense data table, search, archived filter, load more | done | checked | axe not run
| `/app/projects/detail/?id=` | member | Project: sources, reviews, plan, cloud | Mixed panels | PageHeader + tabs; sources table; reviews table | done | checked | axe not run
| `/app/reviews/` | member | All reviews | Plain table | Dense table with severity counts and score | done | checked | axe not run
| `/app/reviews/detail/?id=` (+ `#findings`, `#architecture`, `#cloud`, `#cost`, `#pipelines`, `#plan`, `#export`) | member | Review report | Long page, decorative score | Report header with score + severity bar, hash tabs, findings list with severity, architecture diagram | done | checked | axe not run
| `/app/integrations/` | member | Integrations hub | Gradient icon tiles | List rows with status chips (connected / not configured / unverified) | done | checked | axe not run
| `/app/link-slack/` | member | Slack account link landing | Generic | Centred card | done | checked | axe not run
| `/app/workspaces/` | member | Workspaces | Generic table | Dense table + create dialog | done | checked | axe not run
| `/app/members/` | perm:members | Members, invitations, roles | Generic | Settings-style table with role chips, invite dialog | done | checked | axe not run
| `/app/api-keys/` | perm:apikeys:manage | API keys + MCP setup | Generic | Table + create dialog, one-time secret reveal | done | checked | axe not run
| `/app/audit/` | perm:audit:read | Audit log | Generic | Dense table, filters, chain verification status | done | checked | axe not run
| `/app/settings/` | member | Organization settings | Generic | SettingsLayout (left list + panel) | done | checked | axe not run
| `/app/settings/ai-provider/` | perm:settings | Bring-your-own AI key | Generic | SettingsLayout panel, provider order list | done | checked | axe not run
| `/app/settings/account/` | any signed-in person | Personal account: profile, download my data, delete my account | Missing (PF-024) | Profile card, export button, danger-zone card with typed DELETE dialog (409/422 messages), organizations + rights in the right column; linked from the Organization rail and the account menu | done | checked (1440, 390 dark, 409 dialog) | vitest page.test.tsx (5 tests); axe not run
| suspended org state | member | Org suspended by staff | Gradient icon | Plain alert panel | done | checked | axe not run

## Staff console (`/staff/`, admin host)

| URL | Role | Purpose | Current UX problems | v4 design | Status | Resp. | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| `/staff/` (`#overview`) | staff | Platform overview | Gradient banners + illustrations | Ops console: left rail grouped (Overview, People, Operations, Security), real counts only, "not tracked yet" otherwise | done | checked | axe not run
| `/staff/#organizations` (+ `/<id>`) | staff | Organizations, suspend/restore | Gradient banner | Data table + detail drawer, reason capture | done | checked | axe not run
| `/staff/#users` (+ `/<id>`) | staff | User lookup, reveal email with reason | Same | Same | done | checked | axe not run
| `/staff/#jobs` | staff | Review jobs | Same | Data table, status chips | done | checked | axe not run
| `/staff/#usage` | staff | Usage per org | Same | Data table, "Not recorded" ≠ 0 | done | checked | axe not run
| `/staff/#flags` | staff | Feature flags | Same | Table with switches + reason confirm | done | checked | axe not run
| `/staff/#operators` | staff (owner edits) | Staff access | Same | Table, read-only for non-owners | done | checked | axe not run
| `/staff/#audit` | staff | Platform audit | Same | Dense audit table | done | checked | axe not run
| `/staff/` not staff | member | Access denied | — | Plain no-access state | done | checked | axe not run
