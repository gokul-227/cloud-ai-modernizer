STATUS: REOPENED 2026-12-24 by coordinator. Do the "Added 2026-12-24" section of the product brief (account self-service UI, imprint, security.txt); merge origin/main first. Mark this line complete again (STATUS then COMPLETE) only when that is done and tested.

# v4 redesign — progress

## Resume here
- All 49 rows of ROUTE_MATRIX.md are done: looked at in after-screenshots, defects fixed, committed and pushed to
  `enterprise-transformation/ai-software-modernizer`. Nothing is left in progress.
- Commits: brand rename (f8b0db5), tokens/components/signed-in shell (4572b84), review + project tabs (f257faf),
  neutral colours (83586a3), public shell + landing (72fe157), sign-in, articles, guides, 404, share cards (64e1a68),
  staff console shell (54b15e7), then the screenshot-review fixes: dashboard/reviews (32ddf06), settings/audit/
  workspaces (b59f9ed), article rail + on-this-page contents (9c20c03), staff console readability (5dc5037),
  1024px top bar / footer / table wrap fixes (7107b21).
- If more work is wanted: run axe and the Playwright E2E suite in an environment that allows its own browser
  (see "Not run"), and check Firefox/WebKit.

## How screenshots were taken
- Local stack only (not in the repo): Postgres + Redis as compose project `asm-v4` with memory caps, API
  `uvicorn acf.main:app` on :8000 with dev auth, `next dev` on :3000, seeded demo org with 3 projects and 2
  completed reviews. Stack torn down (volume removed) and dev servers stopped at the end.
- Browser: one background tab in the shared `chrome` MCP server only (the earlier chrome-tab.cjs script is no
  longer allowed and was not used in the final run). Tab closed at the end.
- Staff console: staff endpoints refuse dev tokens, so staff views were shot with an in-tab fetch fixture injected
  for the screenshot only (never in the repo). The suspended-organization state was shot the same way by answering
  `/api/v1/access/effective` with the `suspended` problem code.
- Evidence: `portfolio-program/evidence/asm/before/` and `.../after/` (7 widths 360–1920 for landing, pricing,
  a guide, dashboard, project detail and review detail; 1440 for every other route; dark mode for key app pages).

## Decisions taken
- Kept the existing Tailwind utility names and remapped `slate-*` to the v4 neutral scale and `brand-*` to teal,
  so every page follows the v4 palette without rewriting each class.
- Staff console rail is grouped Overview / People (organizations, users, staff access) / Operations (review jobs,
  usage, flags) / Security (platform audit). There is no Money section because billing is off.
- Pricing shows one free launch plan and "Team and enterprise plans — not on sale yet" with a contact link; no prices.
- Public articles get one left rail (product sections or guide list + "On this page"); the decorative right rail
  at ≥1536px was removed. Settings no longer repeats the About panel as stat tiles.
- Severity summary is labelled "Critical + high, latest" everywhere, because that is what the API number counts.

## Questions for owner
- None blocking.

## Final report
- Routes done: 49 / 49 (ROUTE_MATRIX.md rows; the guides row covers 13 guide pages, review detail covers 8 hash tabs).
- Tests run on the final code: vitest 51 files / 264 tests passed (`--maxWorkers=2`); `tsc --noEmit` passed;
  eslint passed; `next build` (static export) passed.
- Not run: axe accessibility scans, Playwright E2E, Firefox/WebKit — they need a browser the program rules do not
  allow this session to launch. API pytest suite not run in this run (no API code changed in the redesign).
- Known gaps: staff and suspended-state screenshots use fixture data; dark mode follows the system setting at
  load and does not switch live when the system setting changes (unchanged behaviour); phone widths were checked
  for the major routes and the projects/members/audit lists, not every page.
