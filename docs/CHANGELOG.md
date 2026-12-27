# Changelog

## 2026-12-25 — Teamwork on findings, plan risk/effort/progress, schema and endpoint inventory
- Findings: assign to a member, set a due date and keep a comment thread; "Assigned to me" filter; `PATCH /findings/{id}` accepts `assignee_id` and `due_date`; `GET/POST /findings/{id}/comments`. Additive revision b0025 (`finding_comments`, RLS) (ASM-F-019).
- Migration plans: a 0-100 migration risk per component with every factor and its points stated, and the riskiest component per wave (ASM-F-070); effort ranges in person-days per component, wave and plan from `effort.yaml` (`ACF_EFFORT_FILE`), labelled as estimates, and refused at start if invalid (ASM-F-071); status per component on approved plans with % done per wave and history, for people with `migration:manage`. Additive revision b0026 (`plan_item_progress`, append-only, RLS) (ASM-F-073).
- Encryption key rotation: `ACF_ENCRYPTION_KEY_ID` (empty keeps the `enc:v1` format) writes `enc:v2:<id>:`, `ACF_ENCRYPTION_OLD_KEYS` keeps previous keys readable, and `python -m acf.reseal [--dry-run] [--org ID]` re-seals stored credentials with the current key, audited with counts only. Additive revision b0027 (`acf.orgs_with_sealed_values`, ids only) (ASM-F-093).
- Organisation MFA requirement: owners, admins and security engineers can require multi-factor sign-in (Settings > Sign-in security); sessions without it get `mfa_required`. Switched off and labelled "Needs setup" until `ACF_MFA_CLAIM` names the access-token claim the identity provider sends (not yet verified with WorkOS); it can only be turned on from a session that has MFA. API keys are not affected (ASM-F-014).
- AWS connector (still labelled unverified): the read-only scan now also inventories Lambda, ECS/EKS, VPCs, subnets, NAT gateways, load balancers, DynamoDB, CloudTrail and CloudFront, and reports deprecated Lambda runtimes, oversized Lambda memory, EKS endpoints open to the internet, VPCs without flow logs, plain-HTTP load balancers and CloudFront distributions, DynamoDB tables without point-in-time recovery, no multi-region CloudTrail, and regions with GuardDuty or AWS Config off (one finding listing the regions). A denied check is listed as not checked, never as a pass. The review Coverage panel shows the inventory (ASM-F-051).
- Legacy ETL: SSIS packages (.dtsx, 2008 and 2012+ formats), Pentaho transformations and jobs (.ktr/.kjb), Talend job items and Informatica PowerCenter XML exports appear in the Data pipelines inventory and as migration plan components, with the tables they read and write, a step breakdown (data flow, control flow, SQL, script) and a suggested target (for example AWS Glue + Step Functions, or Azure Data Factory with the Azure-SSIS runtime). The XML is parsed with defusedxml (no entities, no external references, size and element caps), and connection strings are never read (ASM-F-043).
- Column lineage: dbt models and `CREATE ... AS SELECT` / `INSERT ... SELECT` statements are parsed with sqlglot (MIT, pure Python, nothing is run) to link each output column to the table columns it comes from, through CTEs, aliases and joins. Columns that cannot be traced are marked "not traced", never guessed, and files that do not parse or exceed the size, column or time limits are counted. The Data pipelines tab answers "what depends on this column?", and `GET /reviews/{id}/lineage?impact=table.column` returns the upstream and downstream columns. Stored with the review like the table lineage (no new tables) (ASM-F-036).
- Backups: each archive gets an HMAC (`.mac`) so a changed or truncated archive is detected, and a row count per table read from the dump; a monthly restore drill (`acf-restore-drill.timer`, idle priority) verifies the archive, restores it into a scratch database, compares every table's row count and logs the result; optional Uptime Kuma push monitors alert on a failed or missed backup or drill (needs setup on the VM) (ASM-F-015).
- Reports: print layout for Save as PDF (A4, no breaks inside findings, repeated table headings) (ASM-F-108); a six-pillar summary of open findings, our own grouping and not endorsed by any cloud provider (ASM-F-052); an API endpoint table.
- Review analyzers: database schema checks from SQL DDL, migrations and SQLAlchemy models (foreign keys without an index, tables without a primary key, very wide tables) (ASM-F-064); API endpoint inventory per service from FastAPI, Flask, Django, Express-style, Spring, ASP.NET, Go and OpenAPI files, shown on the Architecture tab (ASM-F-063); module dependency graph for Python, JS/TS and Java with circular dependencies and the import lines that close them, as a finding, a diagram on the Architecture tab and a report section (ASM-F-062). Run a new review to see them.

## 2026-12-19 — Self-serve sign-up and launch pricing

- Added WorkOS email codes, Google, Microsoft and GitHub sign-in, token refresh and session revocation. Live verification is pending. Revision 0016 adds a verified-subject lookup.
- New users own an organization and can name a workspace, connect an AI provider and create their first project. Demo passcodes remain available.
- Added a configurable trial for organizations without an AI provider. Static checks continue after the trial.
- Added free launch pricing in EUR, public page metadata, robots and sitemap. Billing is unchanged.

## 2026-12-19 — Data pipelines
- Added static inventory, read and write evidence, pipeline findings and migration wave inputs. Run a new code review to see the section. No new migration is needed.

## 2026-12-19 — Migration planning
- Added project migration waves, component decisions, versioned approval, Markdown and CSV exports and downloadable Terraform starters for three clouds. Requires additive revision 0014. Provider validation remains open.

## 2026-12-19 — Project repository exploration
- Added Files, Code map, Wiki and Ask for the latest stored archive. Model-free mode shows cited facts and search matches. Migration 0013 adds the tenant-scoped source index.

## 2026-12-06 — Docs
- Phase 2B report (`docs/phase-reports/PHASE-2B.md`), user guide (`docs/USER-GUIDE.md`), decisions D-12 to D-20, README refresh.

## 2026-12-06 — Customer architecture: current state → target per cloud
- New static analyzer `analyzers/architecture.py` (no code execution): extracts the customer's current architecture graph from Compose, Kubernetes, Dockerfiles, Procfile, Serverless/SAM, workspace layout, dependency manifests and env var names (names only, never values): components, ports, data stores, caches, queues, SaaS APIs, auth approach, jobs/cron, declared vs inferred edges, evidence paths. Stored in `profile.current_architecture`.
- `cloud_map.target_architectures`: deterministic component → managed-service mapping for AWS, Azure and Google Cloud with default strategy, plus Mermaid diagrams (current + each cloud) generated in code. Stored in `profile.target_architectures`.
- Non-functional gap rules (evidence paths): single-replica workloads, self-hosted data containers, missing health checks, stateful app containers, committed `.env` files, no database backup config, SQLite in a server app. (No IaC / CI / observability remain in the inventory analyzer.)
- AI narrative (small third call over the compact graph only): migration phases with rehost/replatform/refactor/retain/retire per component, risks, rationale; references to components not in the graph are dropped; stored in `profile.architecture_narrative` with `origin: "ai"`.
- Web: "Architecture" section on the review report with Current / Target AWS / Azure / Google Cloud tabs, client-rendered Mermaid diagrams (`mermaid` loaded lazily), component → service table with evidence, and AI-labelled migration phases.

## 2026-12-06 — Owner decisions: integrations and review AI
- Jira: sites dropped from a reconnect consent are marked `needs_reconnect` (ticket creation → 409 `needs_reconnect`; Integrations page shows a Reconnect badge/button). Sites skipped because another organization owns them are reported via `?skipped=` and a warning banner (the other organization is never revealed).
- Members can leave an organization (`DELETE /api/v1/members/me`); their Slack links are deleted, audited with reason `member_left`.
- AWS scanner: connections created with explicit `regions` scan only those (allow-list, `region_mode: allowlist`); otherwise all enabled regions are discovered (`all_enabled`). Mode recorded in scan stats.
- Review AI: no inline 30 s wait on a rate-limited cloud-options call. The review completes as partial and a background retry (2, 5, 10 min) fills the options in; state in `coverage.ai.cloud_retry`. The report shows "Cloud options are being generated" and refetches every 30 s while pending.

## 2026-12-05 — Phase 2B
- Integrations hub (connector catalogue with honest status), integrations table with RLS, MCP server at /mcp (6 tools, API-key auth, same RBAC/RLS as REST).

## 2026-12-05 — Phase 2A
- Product Review engine: requirements/zip/public-Git sources, 9-area analyzers, OSV dependency check, AI architecture/feature review via model gateway, review report UI. See docs/phase-reports/PHASE-2A.md.

## 2026-12-05 — Phase 1
- Control-plane API, RLS tenancy, RBAC, audit, web app, CI and container image. See docs/phase-reports/PHASE-1.md.

## 2026-12-05 — Phase 0
- Repository created with master specification.
- Competitor research (AWS Transform, GitHub Copilot, Devin, OpenHands, CAST Highlight, Starko, adjacent tools).
- PRD, architecture, security/threat model, roadmap + risk register, decision log, competitor matrix.
