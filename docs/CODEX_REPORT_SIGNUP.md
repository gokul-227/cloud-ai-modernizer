# Self-serve sign-up handoff

Local changes only. No commit, push, deployment, live service access, database command, payment change or dependency installation.

## Changes and files

- In `apps/api/src/acf`, `api/routers/workos.py`, `main.py`, `config.py` and `ratelimit.py` add WorkOS configuration, email send and verify, OAuth authorization and exchange, refresh and logout. Redis limits email sends per normalized address and per client IP. Errors omit upstream response bodies.
- `auth.py`, `api/routers/organizations.py` and `apps/api/migrations/versions/20261219_0016_workos.py` reuse the identity resolver, owner membership and audit path. Revision 0016 follows 0015. It adds only a restricted subject lookup function for verified JWTs without email. No new table or change to existing RLS policies. Execute is granted to acf_app and revoked from PUBLIC. The function uses the same privileged owner assumption as acf.resolve_user.
- First sign-in uses a subject lock and records organization creation and user sign-up together. Common personal email domains use the first name or mailbox name. Other domains use the domain. Existing accounts with the same email under a different subject, including demo accounts, require support. No automatic account linking. Invitations still require the invited email and reopening the link.
- `domains/review/{provider_settings,engine,explore}.py` and `api/routers/reviews.py` count completed reviews with coverage.ai.used true per organization. The trial applies when no usable customer provider is present. Existing provider order and fallback for customers with keys are unchanged. The in-process worker serializes reviews and retries per organization. Multiple worker processes could race for the final slot.
- Under `apps/web/src`, see `app/login`, `app/onboarding/first`, `app/providers.tsx`, `lib/{api,hooks,reportExport}.ts`, the app layout and staff sign-out. OAuth uses browser state and PKCE. The browser stores both tokens in local storage and rotates them before expiry. Logout attempts remote revocation and clears local state even when offline. First run continues into existing AI settings and the project wizard.
- The home page, pricing, terms, privacy, root and login layouts, PublicShell, publicPages, robots and sitemap define public navigation and indexing. ProductReview, Repository and review detail link to AI settings. The short terms and privacy pages are new draft copy for owner review.
- `infra/compose/compose.vm.yml` now passes through the launch settings. See `docs/deploy/vm-demo.md`, `docs/USER-GUIDE.md` and `docs/CHANGELOG.md`.

## Coordinator configuration

Set `ACF_AUTH_MODE=workos`, `ACF_WORKOS_CLIENT_ID`, server-only `ACF_WORKOS_API_KEY` in Infisical, `ACF_TRIAL_AI_REVIEWS=3` and `ACF_PUBLIC_URL=https://ai-software-modernizer.com` (maps to `ACF_PUBLIC_BASE_URL`). Keep Redis and provider encryption configured. Register `https://ai-software-modernizer.com/login/` in WorkOS and enable all three providers and email codes. Verify trusted proxy forwarding and query string redaction. Demo remains the Compose default until explicitly switched.

## Verification

- API Ruff check and format check passed for src and tests. Offline pytest passed 156 tests using `PYTHONPATH=$PWD/src .venv/bin/python -m pytest --noconftest tests/test_signup_unit.py tests/test_byok_unit.py tests/test_staff_unit.py tests/test_code_index.py tests/test_review_{analyzers,cost,postprocess,security_flow,arch_code,requirements_qa,sec_recall}.py -q` from apps/api. Explicit PYTHONPATH selects this checkout over the virtual environment's editable install. The first collection without it failed to import the new router. The default conftest reads an environment file and rebuilds a database, so it was excluded.
- WorkOS HTTP uses MockTransport in tests. Added `tests/test_signup_api.py` for the coordinator's PostgreSQL suite covering owner provisioning, repeat sign-in and tenant-specific counts. Updated demo tests to supply a generated WorkOS secret for the new configuration requirement.
- Web typecheck, ESLint and Vitest passed, 131 tests across 29 files. Updated the old home CTA and unavailable sign-in assertions intentionally. Added provider, code entry, invalid OAuth state, first workspace, pricing, sitemap, refresh and logout checks. Vitest warned about future Vite config loading.
- Pending coordinator verification includes migration and DB-backed tests, Redis, live WorkOS and JWKS, provider calls, static export, browser E2E, keyboard and responsive checks at 1440, 1280, 768, 390 and 360 pixels. Verify invitation acceptance and that trial exhaustion leaves static results visible.
- KaTeX remains at 0.16.47 in the web installation and lockfile. No newer cached resolution was available inside this checkout. The external npm cache was outside the allowed directory. The Dependabot alert remains open.
