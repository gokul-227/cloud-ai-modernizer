# v4 redesign — progress

## Resume here
- Done and committed: brand rename (f8b0db5), tokens/components/signed-in shell (4572b84), review + project tabs (f257faf),
  neutral colours across app pages (83586a3), public shell + landing (72fe157), sign-in split, articles, guides, 404,
  share cards (64e1a68), staff console shell + phone table labels (54b15e7).
- Next: full screenshot review of every route in ROUTE_MATRIX.md at 1440 and 390, fix defects, then the 7-width
  sweep (360–1920) and dark mode for major routes; mark routes done in the matrix; write DESIGN_SYSTEM.md.
- Local stack for screenshots (not in the repo): Postgres + Redis from an earlier run, API `uvicorn acf.main:app`
  on :8000 with dev auth, `next dev` on :3000; seeded org "Northwind Logistics" with 3 projects and 2 reviews.
  Staff API refuses dev tokens, so staff screenshots use a route-level fixture in the screenshot script only.
- Screenshots are taken in a tab of the owner's Chrome via portfolio-program/tools/chrome-tab.cjs (one tab per sweep).

## Decisions taken
- Kept the existing Tailwind utility names and remapped `slate-*` to the v4 neutral scale and `brand-*` to teal,
  so every page follows the v4 palette without rewriting each class.
- Staff console rail is grouped Overview / People (organizations, users, staff access) / Operations (review jobs,
  usage, flags) / Security (platform audit). There is no Money section because billing is off.
- Pricing shows one free launch plan and "Team and enterprise plans — not on sale yet" with a contact link; no prices.

## Questions for owner
- None blocking.

## Known gaps
- Firefox/WebKit coverage skipped (browser rule 2026-12-24: only tabs of the owner's Chrome).
- Staff screenshots use fixture data (staff endpoints need real staff auth).
