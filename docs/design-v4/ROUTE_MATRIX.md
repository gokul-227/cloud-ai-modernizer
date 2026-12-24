# v4 route matrix — AI Software Modernizer

Static export (Next.js 16, `trailingSlash`). Detail pages take `?id=`; review and staff sections live in the URL hash.
Roles: **anon** = signed out; **member** = any organization member (pages filter by permission); **perm:X** = needs that tenant permission; **staff** = platform staff (`acf.staff`), staff console at `/staff/` (also served on the admin host).

Status values: todo / in-progress / done. "Resp." = screenshots checked at 360–1920. "A11y" = axe/keyboard check. Tests = vitest files covering the route.

## Public and marketing

| URL | Role | Purpose | Current UX problems (before) | v4 design | Status | Resp. | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| `/` | anon | Landing | Blue/violet gradients, rainbow icon tiles everywhere, illustration instead of product, bottom tab bar on public site | Compact top nav, dense hero with real report preview, capability sections, honest pricing teaser, FAQ, legal footer | todo | | | page.test.tsx, brand.test.tsx |
| `/product/` | anon | Product overview | Gradient header panels, decorative borders | Article layout with left section nav, capability list | todo | | | publicSeo.test.tsx |
| `/product/repository-intelligence/` | anon | Capability page | Same as above | Shared capability article template | todo | | | publicSeo.test.tsx |
| `/product/code-review/` | anon | Capability page | Same | Same | todo | | | publicSeo.test.tsx |
| `/product/migration-plans/` | anon | Capability page | Same | Same | todo | | | publicSeo.test.tsx |
| `/product/data-pipelines/` | anon | Capability page | Same | Same | todo | | | publicSeo.test.tsx |
| `/product/integrations/` | anon | Integration status | Same | Same, status chips (available / later) | todo | | | publicSeo.test.tsx |
| `/product/bring-your-own-ai-key/` | anon | BYOK explainer | Same | Same | todo | | | publicSeo.test.tsx |
| `/guides/` | anon | Guide index | Decorative covers with gradients | Dense list/grid of guides with category chips | todo | | | publicSeo.test.tsx |
| `/guides/<slug>/` (13: angularjs-to-angular-or-react, assessing-a-legacy-codebase, cobol-modernisation, dependency-and-vulnerability-triage, dotnet-framework-to-dotnet-checklist, java-8-to-17-checklist, java-8-to-21, jquery-to-modern-javascript, modernising-etl-data-pipelines, on-premises-to-cloud, python-2-to-3-checklist, strangler-fig-migration, writing-a-migration-plan) | anon | Long-form guide | Rainbow first-column table colouring, gradient headings | Article with sticky table of contents, plain tables | todo | | | publicSeo.test.tsx |
| `/pricing/` | anon | Plans | Gradient CTA | Plan table: Free during launch + future paid plans marked "later"; no payment | todo | | | publicSeo.test.tsx |
| `/security/` | anon | Security controls | Gradient header | Article template, control list | todo | | | publicSeo.test.tsx |
| `/faq/` | anon | FAQ | Gradient header | Grouped accordions | todo | | | publicSeo.test.tsx |
| `/quick-scan/` | anon | In-browser legacy scan (no sign-in) | Generic panel | Upload card + results table | todo | | | Scanner.test.tsx |
| `/terms/` `/privacy/` `/legal/` | anon | Legal | Gradient hero article | Plain legal article | todo | | | legal.test.tsx |
| `/<unknown>/` (404) | anon | Not found | Emoji cloud, gradient | Plain error page with search/links | todo | | | — |
| `/share-cards/<file>` | anon | OG image route | n/a (image) | Brand colour only | todo | n/a | n/a | — |
| `/robots.txt` `/sitemap.xml` `/manifest.webmanifest` | anon | Crawlers / PWA | — | Brand name and teal theme | done | n/a | n/a | brand.test.tsx |

## Sign-in and onboarding

| URL | Role | Purpose | Current UX problems | v4 design | Status | Resp. | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| `/login/` | anon | Sign in (dev / demo passcode / WorkOS) | Gradient hero + illustration, full public shell | Facebook-style split: left brand + value line, right white form card | todo | | | login/page.test.tsx |
| `/accept/` | anon/member | Accept invitation | Generic panel | Centred card on app background | todo | | | accept/page.test.tsx |
| `/select/` | member | Choose organization | Plain list | Account chooser card list | todo | | | select/page.test.tsx |
| `/onboarding/` | member (no org) | Create organization | Generic | Centred form card | todo | | | onboarding/page.test.tsx |
| `/onboarding/first/` | member | First project prompt | Generic | Centred card | todo | | | — |

## Signed-in app (`/app/*`)

| URL | Role | Purpose | Current UX problems | v4 design | Status | Resp. | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| shell (all `/app/*`) | member | Navigation | Gradient icon tiles, search only as dialog, theme/sign-out as loose buttons, left rail duplicates top tabs and lists "coming later" items | 56px top bar: logo, pill search with results popover, 5 centre tabs, Create menu + account menu; contextual left rail per section; mobile 48px bar + bottom tabs | todo | | | layout.test.tsx, nav.test.ts |
| `/app/` | member | Redirect to dashboard | Gradient splash | Plain loading state | todo | | | — |
| `/app/dashboard/` | member | Organization home | Gradient stat tiles | Work-page: recent reviews table, severity totals from API, right rail with next steps | todo | | | dashboard/page.test.tsx |
| `/app/get-started/` | member | First-run checklist | Gradient tiles | Checklist list rows with real completion state | todo | | | get-started/page.test.tsx |
| `/app/projects/` | member | Project list | Card-ish table | Dense data table, search, archived filter, load more | todo | | | projects/page.test.tsx |
| `/app/projects/detail/?id=` | member | Project: sources, reviews, plan, cloud | Mixed panels | PageHeader + tabs; sources table; reviews table | todo | | | Repository.test.tsx, MigrationPlan.test.tsx |
| `/app/reviews/` | member | All reviews | Plain table | Dense table with severity counts and score | todo | | | reviews/page.test.tsx |
| `/app/reviews/detail/?id=` (+ `#findings`, `#architecture`, `#cloud`, `#cost`, `#pipelines`, `#plan`, `#export`) | member | Review report | Long page, decorative score | Report header with score + severity bar, hash tabs, findings list with severity, architecture diagram | todo | | | reviewDetails.test.ts, review/*.test.tsx |
| `/app/integrations/` | member | Integrations hub | Gradient icon tiles | List rows with status chips (connected / not configured / unverified) | todo | | | integrations/page.test.tsx |
| `/app/link-slack/` | member | Slack account link landing | Generic | Centred card | todo | | | slack.test.ts |
| `/app/workspaces/` | member | Workspaces | Generic table | Dense table + create dialog | todo | | | workspaces/page.test.tsx |
| `/app/members/` | perm:members | Members, invitations, roles | Generic | Settings-style table with role chips, invite dialog | todo | | | members/page.test.tsx |
| `/app/api-keys/` | perm:apikeys:manage | API keys + MCP setup | Generic | Table + create dialog, one-time secret reveal | todo | | | api-keys/page.test.tsx |
| `/app/audit/` | perm:audit:read | Audit log | Generic | Dense table, filters, chain verification status | todo | | | — |
| `/app/settings/` | member | Organization settings | Generic | SettingsLayout (left list + panel) | todo | | | settings/page.test.tsx |
| `/app/settings/ai-provider/` | perm:settings | Bring-your-own AI key | Generic | SettingsLayout panel, provider order list | todo | | | ai-provider/page.test.tsx |
| suspended org state | member | Org suspended by staff | Gradient icon | Plain alert panel | todo | | | layout.test.tsx |

## Staff console (`/staff/`, admin host)

| URL | Role | Purpose | Current UX problems | v4 design | Status | Resp. | A11y | Tests |
|---|---|---|---|---|---|---|---|---|
| `/staff/` (`#overview`) | staff | Platform overview | Gradient banners + illustrations | Ops console: left rail grouped (Overview, People, Operations, Security), real counts only, "not tracked yet" otherwise | todo | | | staff/page.test.tsx |
| `/staff/#organizations` (+ `/<id>`) | staff | Organizations, suspend/restore | Gradient banner | Data table + detail drawer, reason capture | todo | | | staff/page.test.tsx |
| `/staff/#users` (+ `/<id>`) | staff | User lookup, reveal email with reason | Same | Same | todo | | | staff/page.test.tsx |
| `/staff/#jobs` | staff | Review jobs | Same | Data table, status chips | todo | | | staff/page.test.tsx |
| `/staff/#usage` | staff | Usage per org | Same | Data table, "Not recorded" ≠ 0 | todo | | | staff/page.test.tsx |
| `/staff/#flags` | staff | Feature flags | Same | Table with switches + reason confirm | todo | | | staff/page.test.tsx |
| `/staff/#operators` | staff (owner edits) | Staff access | Same | Table, read-only for non-owners | todo | | | staff/page.test.tsx |
| `/staff/#audit` | staff | Platform audit | Same | Dense audit table | todo | | | staff/page.test.tsx |
| `/staff/` not staff | member | Access denied | — | Plain no-access state | todo | | | staff/page.test.tsx |
