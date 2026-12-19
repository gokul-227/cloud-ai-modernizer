# Repository intelligence handoff — 2026-12-19

## Delivered

- **API** — Six scoped project routes for the latest stored archive. Existing ZIP, inventory, architecture helpers, dependency detection, permissions, model gateway, rate limiting, redaction and audit services are reused. Only review runners can force a rebuild. No changes to staff endpoints, sharing, billing or payments.
- **Index** — Python AST and pattern extractors for JavaScript, TypeScript, Java, Go and C#. First access builds a per-source index with serialized initialization. Search is paged. Wiki pages and Ask link evidence back to file lines. Only indexed metadata and questions are eligible for model input. Without a model the wiki labels its origin and Ask shows matches.
- **Web** — Files, Code map, Wiki and Ask on project detail. Folder navigation, file sizes, source-pinned URLs, line numbers and highlighted ranges, code search, rebuild permission, wiki page selection and answer links. Uses existing light and dark tokens. Other screens are unchanged.
- **Schema** — One additive Alembic revision, 0013 after 0012, creates source_indexes with a tenant/source key, cascading foreign key and forced RLS. Downgrade refuses destructive removal. The migration is unapplied and is needed before using the endpoints.
- **Documentation** — User guide, architecture, gap analysis row 3 and changelog updated. FastAPI generates OpenAPI. No checked-in schema found. No existing test expectations changed.

## Verification commands and results

Run from apps/api. The initial import check below failed because the package resolved to the linked checkout. Adding src fixed resolution. Bytecode writes were disabled for the Python checks.

```sh
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=. .venv/bin/python -c 'import acf; assert "/acf-cx-repo/" in acf.__file__'
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=.:src .venv/bin/python -c 'import acf; assert "/acf-cx-repo/" in acf.__file__'
export PYTHONPATH=.:src PYTHONDONTWRITEBYTECODE=1
.venv/bin/ruff check src tests
.venv/bin/ruff check src tests migrations/versions/*0013*
.venv/bin/mypy src > .mypy-output
.venv/bin/mypy --follow-imports=silent src/acf/api/routers/repository.py src/acf/domains/review/{explore,models,analyzers/code_index}.py
.venv/bin/pytest --noconftest -q tests/test_code_index.py
.venv/bin/pytest --noconftest -q tests/test_code_index.py tests/test_review_arch_code.py tests/test_review_analyzers.py
```

- Ruff passed after formatting and import fixes. An initial zsh invocation passed multiple file names as one argument. Repeating with an array fixed it.
- Full strict mypy failed with 248 errors initially. After fixing the new annotation it still reports 247 errors in 29 other files. Focused mypy passed all four modules. The temporary diagnostics file was removed.
- Isolated tests passed at each stage (14, 17, then 34 and finally 36 with related analyzers). Cases include the six languages, path validation and membership, binary preview, cache reuse, paging, index cap, dependency and line evidence, deterministic fallbacks, gateway redaction and invalid citation rejection. OpenAPI generation checks the six route paths.

Run from apps/web. Typecheck and ESLint passed. Vitest passed 112, then 116, finally 118 tests in 26 files. The runner config loader emitted a deprecation warning. The flags avoid writing caches under linked dependencies.

```sh
npm run typecheck -- --incremental false
npm run lint
npm test -- --no-cache --configLoader runner
```

From the repository root, `git diff --check` passed.

## Not verified and follow-ups

- The normal API fixture reads an environment file and drops and recreates a database. Both operations are forbidden for this task. No migration, Docker/Postgres suite or full API suite ran. The added integration case in test_reviews_api.py covers all routes across tenants, read-only access, rebuild denial and direct database isolation. It needs a permitted disposable test environment.
- No live provider, external repository, network service, real browser or end-to-end session was used. Verify the complete upload-to-citation flow, keyboard handling, contrast and widths 1440, 1280, 768, 390 and 360 in a browser. DOM tests cannot verify layout.
- Static patterns can miss multiline, dynamic or unusual declarations and can produce false positives. Manifest citations use the first matching name. Analysis exclusions apply. Non-Python lines over 2,000 characters are skipped. The index is capped at 50,000 facts. Each new snapshot is scanned in full. Changed-file reuse across snapshots and the wider roadmap graph are outstanding.
- The model sees index facts rather than function bodies. Redaction is pattern-based. Evidence IDs enforce real destinations but cannot establish whether a sentence is true. Existing API rate limiting can fail open if Redis is unavailable. Audit events count gateway requests, not provider retries or billed tokens. No dedicated token ledger was found.
- No dependencies, commits, pushes, deployments, server operations or live data changes.
