# Organisation AI keys

Implemented locally. No commit, push, deployment, migration execution, database access, external provider calls, dependency additions or billing changes.

## What changed

- Up to three providers per organisation. Owner and admin routes support listing, creating, editing, moving, testing and deleting entries. Audit events record the action, entry, provider kind and priority. The integrations secret box encrypts keys. Responses show only key status and the final four characters.
- Organisation settings apply to reviews, retries, repository questions and capabilities. Retries reload settings on each attempt. Groq pacing is separate per saved entry. Failed analysis retains the report's unavailable state with admin guidance.
- HTTPS and public DNS checks apply to organisation endpoints on save and on requests. Requests connect to a checked address with the original host and TLS name. Redirects and environment proxies are disabled for these endpoints. Tests use a 15-second deadline and return a limited set of results.
- Settings now includes the provider editor, ordering, confirmed deletion and connection tests. The project prompt uses configured availability and the latest completed review with AI coverage. It does not poll external providers. The landing page explains launch pricing.

## Files

- `apps/api/migrations/versions/20261219_0015_ai_providers.py` adds the only new table with forced tenant RLS, a tenant policy, grants and a deferred unique priority constraint. No further schema changes are planned.
- Under `apps/api/src/acf/` the changes are in `config.py`, `main.py`, `api/routers/{ai_providers,repository,reviews}.py` and `domains/review/{ai_url,engine,gateway,provider_settings}.py`.
- API tests are in `apps/api/tests/test_byok_unit.py` and `apps/api/tests/test_byok_api.py`.
- Under `apps/web/src/` the changes are in `app/app/settings/ai-provider/{page,page.test}.tsx`, `app/app/settings/page.tsx`, `components/review/ProductReview.tsx` and `app/page.tsx`.
- [D-6 update](DECISIONS.md) and [admin guide](integrations/ai-provider.md).

## Verification

- API Ruff check and format check passed for all 135 source and test files. The app OpenAPI schema generated successfully.
- Offline pytest ran the BYOK unit suite and review unit suites with configuration file loading disabled and `--noconftest`. 820 passed, five database-backed retry tests deselected. One pytest assertion-rewrite warning for already imported anyio. Tests cover HTTP permissions, secret sealing and masking, unsafe addresses, pinned requests, ordering, actual fallback through mock HTTP and probe results.
- The full pytest command would load the development environment file and drop and recreate a database in `tests/conftest.py`. Those actions were prohibited. PostgreSQL migration, real row encryption, RLS, transaction behaviour and the new database-backed API lifecycle test remain unverified. No live AI or browser E2E run. No existing tests changed.
- Additional `mypy src` failed with 238 errors in 28 files. None of the reported errors pointed to added lines or new modules. Unrelated typing issues remain.
- Web typecheck and lint passed. Vitest passed 125 tests across 28 files. The interaction test initially failed because jsdom lacks native dialog methods. A test-only implementation fixed it. Vite warns about future config loader compatibility.
- Git whitespace check passed.

## Handoff and risks

Apply revision 0015 before running the new API. Keep the existing managed encryption key stable. Set `ACF_PLATFORM_AI_FALLBACK=false` for customer-only launch routing. The requested default of true can send code to configured platform providers and use platform tokens. The UI warns about this when enabled. Leave private URLs disabled on shared infrastructure. Enabling them permits HTTP and internal network access for all organisations.

Ollama accepts an empty key. A change of provider or endpoint never transfers a saved key. Other providers require a new key on such changes. A request already in progress can finish with its original settings. Provider terms, costs, model support for JSON output and actual provider connectivity remain unverified. A short chat test cannot establish those properties.
