# End-to-end acceptance test (ASM-F-110)

`apps/web/e2e/acceptance.spec.ts` drives the real product in Chromium with Playwright:

1. development sign-in (new user) and a new organization with its first workspace;
2. the guided first review: a new project, a small synthetic code archive built in the test, AWS as the cloud;
3. waits for the review to complete (deterministic analyzers; no AI provider is configured);
4. findings show file references from the archive;
5. the Markdown report downloads;
6. a share link is created and opens in a signed-out browser context;
7. a migration plan is created for AWS.

axe-core checks the login, get-started, review and project pages; any critical or serious WCAG 2.1 A/AA
violation fails the test.

## How it runs

`apps/web/e2e/run.sh` migrates the database, starts the API with `ACF_ENVIRONMENT=test` (the development
sign-in is refused in every other environment unless the base URL is a loopback address), builds the static
export against it, serves `out/` and runs Playwright. It needs Postgres (pgvector) and Redis and two
throwaway database passwords in `ACF_OWNER_DB_PASSWORD` and `ACF_APP_DB_PASSWORD`.

- CI: the `e2e` job in `.github/workflows/ci.yml` (service containers, Chromium installed per run). On failure
  the Playwright report and traces are uploaded as the `e2e-report` artifact for 7 days.
- Locally: start Postgres and Redis on free ports, export the variables above plus `E2E_PG_PORT` and
  `E2E_REDIS_PORT`, run `npx playwright install chromium` once, then `bash apps/web/e2e/run.sh`.
  `E2E_SKIP_BUILD=1` reuses an existing `out/` built for the same API port.
