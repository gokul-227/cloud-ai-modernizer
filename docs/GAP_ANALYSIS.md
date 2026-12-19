# Cloud AI Modernizer feature audit

Baseline before the redesign. Compared MASTER_SPEC §§2–6 and 13, ROADMAP phases 0–13 and phase-reports/PHASE-2B.md with the checked-out routes and modules. Implemented means a concrete code path exists. Partial means only the named subset exists. Missing means no corresponding product path was found. Unverified means code exists but needs external evidence. Paths below use A for apps/api/src/acf, R for A/api/routers, D for A/domains and W for apps/web/src/app. Tests are evidence of intended coverage, not proof of a live connection.

| Spec module and feature | Status | Evidence and gap |
|---|---|---|
| 1 Sign-in, organisation selection and onboarding | implemented | R/organizations.py issues dev and demo tokens and returns memberships. W/login, select, onboarding and accept handle entry. |
| Registration, enterprise identity, SSO and provisioning | partial | A/auth.py and config.py have identity configuration. W/login/page.tsx only submits dev/demo. No self-service registration or SCIM router. |
| Workspaces, projects, environments and assignments | implemented | R/workspaces.py exposes scoped CRUD and assignments. W/app/projects/detail and workspaces provide project tools. |
| Users, invitations, custom roles, keys and tenant settings | implemented | R/access.py and organizations.py, A/rbac.py and W/app/{members,api-keys,settings}. Membership management is tenant scoped. |
| Staff operations | partial | R/staff.py, D/platform, W/staff and migration 0012 cover staff roles, masked directories, suspension, audit, jobs, review usage and a sharing flag. PostgreSQL, WorkOS browser access and visual acceptance remain unverified. See [staff report](CODEX_STAFF_REPORT.md). |
| Billing, subscriptions, quotas and model metering | missing | Billing is planned. Model calls and tokens lack durable totals. No payment change. Agent history and general failed-job retry remain unavailable. |
| 2 Integration management | partial | R/integrations.py lists catalogue, connections and disconnect. D/integrations/secrets_box.py encrypts integration secrets. No general scheduled sync or production vault migration demonstrated. |
| GitHub install, snapshots, webhook and opt-in PR comments | unverified | R/github.py and D/integrations/pr_review.py, tests/test_pr_review.py under apps/api. Real provider flow unconfirmed. |
| GitLab and Bitbucket apps, other CI, support and monitoring connectors | missing | No corresponding R handlers or D/integrations clients. Public Git import is separate. |
| Slack linking and commands, Jira and Linear ticket creation | unverified | R/slack.py and tickets.py, D/integrations/slack_bot.py and trackers.py. Need real tenants. |
| MCP tools | implemented | R/mcp.py exposes project and review operations. See apps/api/tests/test_integrations_mcp.py. |
| AWS, Azure and Google Cloud access and inventory | unverified | R/cloud.py setup and verification, D/integrations/{aws,cloud,federated}.py. No account tests here. |
| 3 Source ingestion and discovery | partial | R/reviews.py accepts text, archives and Git. D/review/fetch.py and analyzers/{inventory,dependencies,arch_code}.py extract facts. R/repository.py and D/review/{analyzers/code_index,explore}.py add a per-source index, file and line browsing, cited wiki and Q&A. The project detail shows all four tabs. Changed-file reuse across snapshots and real-repository acceptance remain open. |
| 4 Assessment, debt, security, performance and diagrams | partial | D/review/analyzers/{quality,security,security_flow,infra,architecture,arch_iac,arch_helm}.py and postprocess.py supply static findings and scores. W/../components/review/Architecture.tsx renders diagrams. No cross-file flow analysis, measured runtime profiling or complete 7R workflow. |
| Requirements, suggestions, findings and report export | implemented | D/review/analyzers/requirements.py, suggestions.py, report.py, shares.py and R/reports.py. W/app/reviews/detail embeds reports. |
| 5 Three-cloud designs and comparison | partial | Review mappings and relative costs feed AWS, Azure and GCP Terraform starter previews and ZIP downloads. Offline formatting and HCL parsing tested. Provider validation, exact service coverage and price quotes remain open. |
| 6 Cost intelligence | partial | D/review/analyzers/cost.py and W/../components/review/CostEfficiency.tsx provide recommendations. No complete source-dated three-cloud price model or budget enforcement. |
| 7 Migration planning and execution | partial | Project plans include dependency waves, manual preflight checks, strategy edits, version history, audited approval and exports. Evidence precision varies. No automated checks, execution, dry run or rollback service. |
| 8 Software factory | partial | D/integrations/pr_review.py reviews existing changes. Task planning, coding sessions, patch generation, test execution, draft PR creation, approval and merge tracking missing. |
| 9 Model gateway and review jobs | partial | D/review/{gateway,engine}.py and A/main.py handle inference and review processing. Provider availability unverified. No durable multi-agent scheduler, agent registry, memory, skills, evaluation or approval queue. |
| 10 Isolated execution | missing | D/review/fetch.py reads sources. No sandbox execution service, egress broker or isolation acceptance suite found. |
| 11 Data engineering | missing | D/review/analyzers covers static signals only. No pipeline lineage, synthetic validation or optimisation PR workflow. |
| 12 Product feedback | missing | D/integrations/trackers.py creates tickets from findings. No feedback ingestion, clustering, impact or delivery tracking. |
| 13 Operations | missing | R lacks incident, monitoring, drift, RCA and remediation workflows. Slack review notifications do not provide a notification centre. |
| 14 Tenant protection and audit | implemented | A/db.py, rbac.py, D/audit, R/workspaces.py audit list and verification, apps/api/tests/test_tenant_isolation.py. Runtime isolation remains unverified here. |
| Governance, recovery and operational readiness | partial | A/logging.py, errors.py and ratelimit.py provide controls. No evidence here of comprehensive policy approvals, compliance reports, tested recovery, load or penetration results. |

Phase 0 has architecture and research documents. Phase 1 has substantial implementation, but CI and database acceptance were not verified here. Phase 2B includes parts of phases 3–6 ahead of the roadmap while phase 2 provider acceptance remains open. Neither §13 end-to-end workflow can finish with the available APIs. The original naming decision is resolved for display only. Domain ownership, deployment and provider registration remain unverified.
