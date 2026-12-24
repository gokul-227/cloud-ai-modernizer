STATUS: REOPENED 2026-12-24 19:40 by coordinator. Fix the web findings of portfolio-program/registers/codex-review-asm.md: CX-asm-001 (copy only: say truthfully that organizations keep audit history that may include your email from invitations and the IP addresses you used, kept for security), CX-asm-003, CX-asm-004 (link the account page from onboarding and the suspension notice; suspended users: say self-delete is unavailable and give contact@ai-software-modernizer.com), CX-asm-009, CX-asm-010 (privacy notice paragraph, same truthful wording as 001). The coordinator fixes the API side (001 data, 002, 005, 006) on main: merge origin/main before finishing. Tests for each. Mark this line complete again (STATUS then COMPLETE) only when done.

# v4 redesign — progress

## Resume here
- 2026-12-24 reopen done: merged origin/main (account API), built Settings → Account (`/app/settings/account/`: download my
  data, delete my account with typed DELETE, sign-out to `/`, 409 detail shown as-is, 422 explained), `/impressum/` imprint
  (operator name + contact@ai-software-modernizer.com only; `/legal/` shows the same page with canonical `/impressum/`) and
  `public/.well-known/security.txt` (Expires 2027-12-24). Footers (public + app rail) link Imprint and security.txt.
  Matrix now 52 rows, all done. Evidence: `after/settings-account-*.png`, `after/impressum-*.png` (account page shot with
  an in-tab fetch fixture, never in the repo).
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
- Account settings live at `/app/settings/account/` in the Organization rail and the account menu ("Your account"), since the
  shell has no separate personal section. The delete call sends no organization header.
- `/impressum/` is the imprint address; the older `/legal/` keeps working with the same content and points search engines
  at `/impressum/`. security.txt expires exactly one year out (2027-12-24) as the brief asked; renew before then.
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
- Routes done: 52 / 52 (49 + account settings, imprint, security.txt added 2026-12-24) (ROUTE_MATRIX.md rows; the guides row covers 13 guide pages, review detail covers 8 hash tabs).
- Tests run on the final code: vitest 53 files / 273 tests passed (`--maxWorkers=2`); `tsc --noEmit` passed;
  eslint passed; `next build` (static export) passed.
- Not run: axe accessibility scans, Playwright E2E, Firefox/WebKit — they need a browser the program rules do not
  allow this session to launch. API pytest suite not run in this run (no API code changed by this branch; the account API and its tests came from main and need Postgres).
- Known gaps: staff and suspended-state screenshots use fixture data; dark mode follows the system setting at
  load and does not switch live when the system setting changes (unchanged behaviour); phone widths were checked
  for the major routes and the projects/members/audit lists, not every page.
