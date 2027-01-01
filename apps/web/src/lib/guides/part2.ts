import type { Guide } from "./types";

export const GUIDES_PART_2: Guide[] = [
  {
    slug: "dotnet-framework-to-dotnet-checklist",
    faq: [
      { question: "Can a .NET Framework to .NET 8 project reuse its work?", answer: "Yes. Keep the SDK-style conversion and portability tests. If an intermediate build targets net8.0, retarget the application and its CI image to a supported release and repeat the hosting tests before deployment." },
      { question: "Does the first release need Linux?", answer: "No. Keep Windows hosting while validating the runtime if the application depends on Windows authentication or native libraries. Separate the OS change from the runtime change." },
    ],
    path: "/guides/dotnet-framework-to-dotnet-checklist/",
    title: ".NET Framework to .NET checklist",
    headline: ".NET Framework to Modern .NET Upgrade Checklist",
    summary:
      "Step-by-step checklist for moving .NET Framework apps to modern .NET: SDK-style projects, NuGet triage, ASP.NET Core shifts and Linux hosting.",
    category: "Runtime Upgrade",
    datePublished: "2026-12-19",
    readingMinutes: 8,
    keywords: [
      "dotnet framework to dotnet migration",
      "net framework upgrade checklist",
      "aspnet core migration",
      "windows to linux containers",
    ],
    intro: [
      "Planning a move from .NET Framework to .NET 8? Microsoft support for .NET 8 ended on 10 November 2026. Treat it as a compatibility milestone and choose a supported release for production. Unlike a minor version bump, however, it spans major changes in project files, web hosting pipelines, configuration and Windows-only APIs.",
      "The safest path converts bottom-up — starting with shared class libraries, isolating Windows-only dependencies and migrating web entrypoints incrementally rather than rewriting everything at once.",
    ],
    sections: [
      {
        id: "classify-windows-dependencies",
        heading: "1. Classify solution projects and Windows-only APIs",
        paragraphs: [
          "Before touching a single .csproj file, inventory every project in the solution along with its NuGet packages, target frameworks and OS assumptions. Class libraries that only use core BCL types and data structures port quickly; applications tied deeply to IIS modules, WCF server hosting, System.Drawing (GDI+), Windows Registry, MSMQ or COM interop need explicit replacement plans.",
          "Group projects into three buckets: portable libraries (candidate for .NET Standard 2.0 or multi-targeting first), web/API hosts (ASP.NET MVC/Web API → ASP.NET Core, or strangler-fig proxy) and Windows-bound components (isolate, rewrite or retain temporarily on Windows nodes).",
        ],
        checklist: [
          "List every .csproj, packages.config, Directory.Packages.props and packages.lock.json across the solution.",
          "Identify usages of System.Web, WCF server hosts, Web Forms, AppDomain remoting, BinaryFormatter and Windows Registry.",
          "Check for third-party DLLs checked into lib/ folders that lack NuGet packages or modern .NET targets.",
          "Separate database access (EF6 vs EF Core, System.Data.SqlClient vs Microsoft.Data.SqlClient).",
        ],
      },
      {
        id: "convert-project-files",
        heading: "2. Convert to SDK-style projects and PackageReference",
        paragraphs: [
          "Legacy verbose .csproj files and packages.config lock your team into older MSBuild semantics. Converting to SDK-style project files with PackageReference makes dependency graphs transparent, removes merge-conflict noise and enables cross-platform dotnet build commands.",
          "Where a library must support both a legacy .NET Framework web host and a new modern .NET service during transition, multi-target temporarily (for example, net48 and net8.0) so both consumers share one tested codebase.",
        ],
        code: {
          label: "Multi-targeting bridge during incremental migration",
          content: `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFrameworks>net48;net8.0</TargetFrameworks>
    <LangVersion>latest</LangVersion>
    <Nullable>enable</Nullable>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.Data.SqlClient" Version="5.2.0" />
  </ItemGroup>
</Project>`,
        },
      },
      {
        id: "triage-nuget-packages",
        heading: "3. Triage NuGet dependencies bottom-up",
        paragraphs: [
          "Start at leaf libraries with no internal project references and move upward toward executables. For each package in packages.config or PackageReference, verify whether it targets netstandard2.0+, has a maintained modern .NET release or needs a replacement.",
        ],
        bullets: [
          "Replace BinaryFormatter immediately — it is unsafe and removed/disabled in modern .NET. Move wire and cache payloads to System.Text.Json or protobuf.",
          "Replace System.Data.SqlClient with Microsoft.Data.SqlClient for ongoing TLS and authentication updates.",
          "Evaluate CoreWCF (for server-side WCF compatibility) or gRPC/REST APIs when retiring legacy SOAP services.",
          "Enable central package management (Directory.Packages.props) and lockfiles (RestorePackagesWithLockFile) so builds are reproducible and vulnerability scans stay exact.",
        ],
      },
      {
        id: "web-host-and-config",
        heading: "4. Refactor ASP.NET hosting, configuration and DI",
        paragraphs: [
          "ASP.NET Core replaces Global.asax, Web.config transforms, HttpContext.Current and IIS pipeline modules with a cross-platform Kestrel host, middleware pipeline, built-in dependency injection and structured IConfiguration sources (appsettings.json, environment variables, secret managers).",
          "For large ASP.NET Framework web apps, pair a reverse-proxy strangler-fig pattern (such as YARP) with shared session/authentication adapters so individual controllers move to ASP.NET Core while the remaining routes continue running on IIS.",
        ],
        bullets: [
          "Remove static HttpContext.Current calls; inject IHttpContextAccessor only where request scope cannot be passed explicitly.",
          "Convert Web.config appSettings and connectionStrings to strongly typed options bound via IConfiguration — never commit production connection strings.",
          "Translate custom IHttpModule and IHttpHandler implementations into ASP.NET Core middleware.",
          "Verify CORS policies, cookie SameSite/Secure flags and forwarded-headers handling behind cloud load balancers.",
        ],
      },
      {
        id: "linux-containers-and-behavior",
        heading: "5. Test cross-platform Linux differences early",
        paragraphs: [
          "Moving from Windows IIS to Linux containers surfaces subtle platform differences that compile cleanly yet break at runtime:",
        ],
        checklist: [
          "File paths: Linux filesystems are case-sensitive and use forward slashes. Audit hard-coded backslashes and mixed-case template paths.",
          "Time zones: Windows IDs vs IANA IDs (modern .NET handles conversions better with ICU, but verify scheduled jobs and database timestamps).",
          "Globalization and sorting: ICU replaced NLS on Linux; verify string comparisons, decimal/date parsing and culture-sensitive tests.",
          "TLS and certificates: Verify outbound HTTPS trusts the container CA bundle and remove hard-coded certificate store paths.",
        ],
      },
      {
        id: "stage-cutover",
        heading: "6. Plan cutover with measurable parity checks",
        paragraphs: [
          "Migrate background workers and read-only APIs before core transactional endpoints. Run integration tests against the same database schema from both hosts during parallel execution, validate auth tokens and cookie compatibility across old and new routes, and maintain an instant reverse-proxy rollback rule until telemetry stabilizes.",
        ],
      },
    ],
    howProductHelps: {
      intro:
        "AI Software Modernizer provides read-only analysis of .NET repositories to speed up dependency discovery, architecture mapping and migration wave planning.",
      points: [
        "NuGet vulnerability scanning reads packages.lock.json, packages.config and literal or centrally managed PackageReference versions against OSV.dev (never sending source code).",
        "Static repository indexing extracts C# declarations, imports and references across the codebase with source-pinned links back to exact lines.",
        "Architecture extraction detects SQL Server and other data store drivers, containers, Terraform, Bicep/ARM and Kubernetes configs to build current-state graphs and AWS, Azure or Google Cloud target mappings.",
        "Migration plans group circular dependencies, suggest strategies and relative sizes, and export stakeholder-ready Markdown, CSV and baseline Terraform starters.",
      ],
      primaryProductPath: "/product/migration-plans/",
      primaryProductLabel: "Explore migration plans",
    },
    relatedGuideSlugs: [
      "strangler-fig-migration",
      "dependency-and-vulnerability-triage",
      "writing-a-migration-plan",
    ],
    relatedProductPaths: [
      { path: "/product/migration-plans/", label: "Migration plans & waves" },
      { path: "/product/code-review/", label: "Static & AI-assisted code review" },
      { path: "/product/repository-intelligence/", label: "Repository intelligence" },
    ],
  },
  {
    slug: "modernising-etl-data-pipelines",
    faq: [
      { question: "What should a replay compare?", answer: "Compare keys, rejects and downstream side effects alongside aggregate row counts. Repeat the same partition to catch duplicate writes." },
    ],
    path: "/guides/modernising-etl-data-pipelines/",
    title: "Modernising ETL data pipelines",
    headline: "ETL modernization: migrate batch pipelines safely",
    summary:
      "How to map lineage across Airflow, dbt, Spark, SQL and Kafka, validate idempotency, triage secrets and move batch jobs in controlled waves.",
    category: "Data Engineering",
    datePublished: "2026-12-19",
    readingMinutes: 8,
    keywords: [
      "etl pipeline modernization",
      "data pipeline lineage",
      "airflow dbt spark migration",
      "cloud data warehouse migration",
    ],
    intro: [
      "Application teams often underestimate how tightly production services couple to batch ETL jobs, analytics models and event streams. Moving an operational database can disrupt downstream Airflow DAGs, dbt models, Spark jobs and SQL scripts. A report may still refresh while reading an outdated table.",
      "Modernising data pipelines safely starts with static lineage discovery, strict idempotency checks and upstream-first migration waves verified with synthetic or shadow data.",
    ],
    sections: [
      {
        id: "replay-orders",
        heading: "Worked example for a nightly orders pipeline",
        paragraphs: [
          "Choose a closed business day and pin the source snapshot and time zone. Write the new job’s output to a separate table with delivery disabled. Compare both tables by order ID and currency. A missing order and a duplicated order can cancel out in a row count.",
          "Replay the same snapshot. Check that the second run creates no extra orders or notifications. Then add a late refund and interrupt the job after the write but before the checkpoint. Restart it and verify that the refund appears once and that unaffected partitions stay unchanged.",
          "Before switching readers, record the old table name and last successful checkpoint. If keys or currency totals disagree, keep readers on the old table and inspect the first transformation where the records diverge.",
        ],
      },
      {
        id: "inventory-jobs-and-orchestrators",
        heading: "1. Inventory every orchestrator, job and warehouse target",
        paragraphs: [
          "Data estates grow organically across folders, repos and cloud services. Build a single inventory spanning orchestrated DAGs (Apache Airflow TaskFlow or classic operators), SQL transformation projects (dbt models, macros, sources), distributed compute jobs (PySpark, Scala Spark, Google Dataflow), streaming clients (Kafka producers and consumers), cloud pipelines (Azure Data Factory JSON/Terraform) and warehouse definitions (Redshift, BigQuery, Snowflake).",
          "Flag legacy credential handling immediately: hardcoded database passwords inside JDBC/SQLAlchemy URLs, static AWS keys in Spark configs or plain-text SAS tokens checked into JSON pipeline definitions should be rotated and moved to a secret manager before any cloud move.",
        ],
      },
      {
        id: "map-directed-lineage",
        heading: "2. Map directed read and write lineage",
        paragraphs: [
          "A table name in isolation tells you nothing about blast radius. Map directed edges showing which job reads which dataset, topic or table — and which downstream models consume its output. Watch for implicit coupling where two jobs communicate only via a shared S3/GCS/Blob prefix or an undocumented staging table.",
        ],
        checklist: [
          "Trace Airflow upstream/downstream task edges alongside dataset reads and writes.",
          "Capture dbt ref() and source() dependencies and flag referenced models that lack schema tests.",
          "Document Kafka topic producers, consumers, serialization formats and retention settings.",
          "Identify dynamic dataset names constructed at runtime that static scans may miss, and confirm them with data owners.",
        ],
      },
      {
        id: "separate-storage-compute-orchestration",
        heading: "3. Decouple orchestration, compute and storage decisions",
        paragraphs: [
          "Avoid changing your scheduler, compute engine, SQL dialect and warehouse vendor in a single cutover. Decoupling those layers keeps debugging bounded:",
        ],
        bullets: [
          "Lift orchestration or standardize DAG packaging first while keeping target tables stable. Containerizing legacy Airflow operators removes OS-level dependency drift before you touch SQL or Spark code.",
          "Migrate compute (for example, legacy Spark cluster to managed serverless Spark or Dataflow) against staging outputs and diff row counts, null distributions and deterministic checksums across representative partitions.",
          "Translate warehouse SQL dialects incrementally — identifier quoting, date math, window functions, NULL ordering, JSON path syntax and decimal/numeric precision differ subtly across Redshift, BigQuery and Snowflake.",
          "Decide explicitly between batch backfill and change data capture (CDC) for large mutable tables so cutover does not require multi-day reporting freezes.",
        ],
      },
      {
        id: "idempotency-and-backfills",
        heading: "4. Enforce idempotency and data quality gates",
        paragraphs: [
          "Retries are guaranteed in cloud environments. A pipeline that appends rows unconditionally creates duplicate records the first time a worker times out and restarts. Every migrated job must be safe to run twice for the same partition or logical date.",
        ],
        code: {
          label: "Wave preflight checklist for each migrated data job",
          content: `1. Schema tests present   : not_null and unique on primary keys of referenced models
2. Idempotency verified   : run a small batch twice -> identical row count & hash
3. Backfill window tested : replay historical slice without mutating unrelated partitions
4. Credential hygiene     : zero passwords or tokens in URLs, configs or DAG definitions
5. Consumer parity check  : compare row counts, null rates and totals vs legacy output`,
        },
      },
      {
        id: "sequence-waves-upstream-first",
        heading: "5. Migrate upstream-first in thin vertical slices",
        paragraphs: [
          "Move raw ingestion and prerequisite datasets in Wave 1, core transformations in Wave 2 and BI/ML consumers in Wave 3 — or better yet, pick one end-to-end business domain (for example, marketing attribution or invoice reporting) to validate your new platform patterns before migrating the entire warehouse.",
          "Remember that data jobs often have hidden time-zone assumptions (local server time vs UTC), late-arriving event tolerances and SLA deadlines tied to finance or executive reporting calendars. Freeze legacy writes only after dual-run parity holds across at least one full reporting cycle.",
        ],
      },
      {
        id: "monitor-and-decommission",
        heading: "6. Track freshness, cost drivers and retirement",
        paragraphs: [
          "Static analysis cannot measure actual row volumes, skew, query execution time or warehouse credits. Pair your migrated pipelines with runtime telemetry: row-count anomaly checks, schema-drift alerts, freshness SLAs and per-job compute tracking. Once downstream dashboards point exclusively to the new tables and bake windows expire, pause old Airflow schedules and archive legacy buckets so you do not pay twice for stale pipelines.",
        ],
      },
    ],
    howProductHelps: {
      intro:
        "AI Software Modernizer inspects data-engineering repositories statically — without executing DAGs, Spark jobs or Jinja templates — to map lineage and feed migration plans.",
      points: [
        "Discovers Airflow DAGs/tasks/dependencies, dbt models/sources/tests, PySpark and Scala Spark operations, SQL statements, Python Kafka clients, Azure Data Factory JSON/Terraform pipelines, Dataflow jobs and Redshift/BigQuery/Snowflake resources.",
        "Builds directed read/write lineage linked to exact source paths and line numbers, bounded safely at 2,000 items and 2,000 edges (labelled when truncated).",
        "Flags referenced dbt models missing schema tests and credentials embedded inside connection URLs (keeping secret values redacted).",
        "Feeds data jobs, datasets, topics and warehouse resources directly into migration wave planning as prerequisite edges. Note: starter Terraform does not yet generate templates for data-service types, and runtime row counts or spend are not measured.",
      ],
      primaryProductPath: "/product/data-pipelines/",
      primaryProductLabel: "Explore data-pipeline analysis",
    },
    relatedGuideSlugs: [
      "assessing-a-legacy-codebase",
      "writing-a-migration-plan",
      "strangler-fig-migration",
    ],
    relatedProductPaths: [
      { path: "/product/data-pipelines/", label: "Data-pipeline discovery & lineage" },
      { path: "/product/migration-plans/", label: "Migration plans & waves" },
      { path: "/product/repository-intelligence/", label: "Repository intelligence" },
    ],
  },
  {
    slug: "dependency-and-vulnerability-triage",
    faq: [
      { question: "Is a dependency match enough to establish exposure?", answer: "Verify the resolved version, shipped artifact and reachable code path. Document uncertainty when any of these are missing." },
    ],
    path: "/guides/dependency-and-vulnerability-triage/",
    title: "Dependency & vulnerability triage",
    headline: "Dependency and Vulnerability Triage Before Migration",
    summary:
      "How to separate exploitable risk from upgrade noise across lockfiles, OSV advisories, transitive packages and end-of-life runtimes.",
    category: "Security",
    datePublished: "2026-12-19",
    readingMinutes: 7,
    keywords: [
      "dependency triage",
      "vulnerability management migration",
      "osv dev scanning",
      "lockfile security audit",
    ],
    intro: [
      "Running a naive vulnerability scanner against a five-year-old codebase produces hundreds of alerts — and teams respond by either freezing the migration to upgrade everything or ignoring the report entirely. Neither works.",
      "Effective pre-migration triage separates genuine exposure (reachable runtime code, internet-facing services, end-of-life runtimes, leaked credentials) from low-signal noise (dev-only tooling, unreachable transitive functions, duplicate findings for the same library).",
    ],
    sections: [
      {
        id: "start-with-exact-lockfiles",
        heading: "1. Distinguish resolved lockfiles from unresolvable ranges",
        paragraphs: [
          "Accurate advisory matching requires exact installed versions. Scanning a manifest full of caret ranges (^4.17.0), wildcards (*) or Maven property placeholders (${spring.version}) either misses vulnerable transitive packages or flags versions you are not actually running. Transitive dependencies frequently account for the majority of the installed graph, so relying only on top-level manifest declarations leaves blind spots.",
          "Audit which lockfiles exist across every ecosystem in your repository (poetry.lock, uv.lock, pdm.lock, Pipfile.lock, package-lock.json, Gemfile.lock, packages.lock.json, go.sum, composer.lock, Cargo.lock, Gradle lockfiles). Where a manifest cannot be resolved statically without a build, record it explicitly as unanalysed coverage rather than assuming it is clean. That transparency lets reviewers prioritize generating lockfiles in CI before the migration cutover.",
        ],
      },
      {
        id: "deduplicate-and-rank",
        heading: "2. Deduplicate advisories and apply realistic weighting",
        paragraphs: [
          "A single outdated package often carries six separate CVEs covering the same fix version. Showing six separate tickets encourages ticket fatigue and masks real priorities. Roll findings up to one actionable upgrade decision per package (identifying the minimum patched version that clears the set).",
          "In addition, remember that static advisory matching cannot prove reachability on its own. Treat vulnerability advisories with calibrated weight alongside direct code-level issues such as SQL injection, SSRF or committed secrets, which represent immediate, confirmed patterns in your own source code.",
        ],
        code: {
          label: "Practical four-tier triage order before cutover",
          content: `Tier 1 (Fix before cloud exposure) : Exposed secrets, critical injection/SSRF/auth flaws,
                                     actively exploited runtime bugs in public services
Tier 2 (Fix in migration wave)     : EOL runtimes, critical/high runtime deps with clean upgrades
Tier 3 (Schedule post-cutover)     : Medium/low runtime deps, unreachable transitive advisories
Tier 4 (Accept / isolate / track)  : Dev/test-only tooling not shipped into production images`,
        },
      },
      {
        id: "exclude-nonprod-noise",
        heading: "3. Filter vendored, generated and test-only artifacts",
        paragraphs: [
          "Legacy repositories frequently check in minified JavaScript bundles, third-party vendor/ directories, generated protobuf stubs or fixture files under tests/. Triaging them side by side with hand-written production code obscures the real attack surface.",
          "Separate production runtime images from build/test dependencies using multi-stage builds, lockfiles with explicit dev groups and path-based exclusion rules — while keeping visibility into excluded counts so reviewers always know what was skipped.",
        ],
      },
      {
        id: "handle-abandoned-and-eol",
        heading: "4. Handle end-of-life runtimes and abandoned libraries",
        paragraphs: [
          "Zero-day patches stop arriving when a runtime or library hits end-of-life. Check both language runtimes (such as legacy Python 3.9 and earlier, or Node 20 and earlier as they reach EOL) and core framework dependencies.",
          "When a vulnerable package is abandoned with no patched release, choose deliberately between three options: replace it with an actively maintained alternative, remove the feature/usage if dead code, or isolate it behind strict network and input validation controls with a dated retirement ticket.",
        ],
      },
      {
        id: "protect-source-during-scans",
        heading: "5. Keep dependency checks privacy-preserving",
        paragraphs: [
          "Querying an external advisory database does not require uploading proprietary source code. Prefer workflows that transmit only ecosystem name, package name and resolved version (for example, to the public OSV.dev API) — and never include private internal package names if your policy forbids sharing metadata outside your network.",
          "When reviewing findings in a ticket tracker or pull request, keep the evidence minimal: manifest path, package name, installed version, advisory identifier and target patched version. Avoid pasting entire environment dumps or registry authentication tokens alongside vulnerability summaries.",
        ],
      },
      {
        id: "keep-upgrades-incremental",
        heading: "6. Ship safe upgrades in small reversible batches",
        checklist: [
          "Upgrade one ecosystem or major package family at a time so test failures map to one root cause.",
          "Check release notes for breaking serialization, crypto, TLS or default-header changes before bumping majors.",
          "Keep exact version pins and lockfiles in source control and fail CI on floating base image tags.",
          "Link high-priority findings directly to issue tracker tickets with the exact file path, package name and suggested target version.",
          "Verify whether a transitive vulnerability can be cleared by bumping its direct parent package before resorting to overrides or resolutions.",
          "Re-run the full static scan after every batch so fixed packages drop off and newly introduced conflicts appear immediately.",
        ],
      },
    ],
    howProductHelps: {
      intro:
        "AI Software Modernizer combines privacy-preserving OSV.dev dependency checking with calibrated scoring and noise reduction.",
      points: [
        "Scans pinned manifests and lockfiles across PyPI, npm, Maven, RubyGems, NuGet, Go, Packagist and crates.io. Only ecosystem, package name and version are queried against OSV.dev when enabled — never source code.",
        "Unresolved version ranges are listed honestly in report coverage as not analysed rather than silently ignored.",
        "Rolls dependency advisories up to one finding per package and weights them at 0.5x relative to confirmed code findings because static reachability is unknown.",
        "Skips vendored libraries, generated files, minified bundles and lockfile bodies during code checks while reporting excluded counts.",
      ],
      primaryProductPath: "/product/code-review/",
      primaryProductLabel: "Explore code review & OSV checks",
    },
    relatedGuideSlugs: [
      "assessing-a-legacy-codebase",
      "python-2-to-3-checklist",
      "java-8-to-17-checklist",
    ],
    relatedProductPaths: [
      { path: "/product/code-review/", label: "Static & AI-assisted code review" },
      { path: "/security/", label: "Security controls & data flows" },
      { path: "/product/integrations/", label: "Jira, Linear & MCP integrations" },
    ],
  },
  {
    slug: "writing-a-migration-plan",
    faq: [
      { question: "When is a wave ready?", answer: "Require an owner, test evidence, a decision point and a recovery procedure that the on-call team has rehearsed." },
    ],
    path: "/guides/writing-a-migration-plan/",
    title: "Writing a migration plan",
    headline: "Writing a Migration Plan Your Team Will Follow",
    summary:
      "How to structure a practical cloud migration plan with dependency waves, 7R-style strategies, rollback checks, sizing rules and explicit approvals.",
    category: "Planning",
    datePublished: "2026-12-19",
    readingMinutes: 8,
    keywords: [
      "cloud migration plan",
      "migration wave planning",
      "7r migration strategy",
      "migration runbook template",
    ],
    intro: [
      "Too many migration plans end up as 40-slide decks nobody opens after kickoff. Engineers ignore plans that gloss over circular dependencies, assign unrealistic blanket timelines or omit rollback steps.",
      "A migration plan teams actually follow is concise, backed by repository evidence, organized into dependency-ordered waves, honest about unknowns and explicit about who approves each milestone.",
    ],
    sections: [
      {
        id: "define-scope-and-non-goals",
        heading: "1. State scope, target cloud and explicit non-goals",
        paragraphs: [
          "Open every plan with one short page covering what is in scope, what stays untouched (non-goals), the target cloud platform (AWS, Azure, Google Cloud or undecided pending trade-off review) and the concrete business outcome driving the move — for example, exiting an end-of-life runtime, retiring a datacenter lease or simplifying operational ownership.",
          "Calling out non-goals prevents scope creep such as sneaking a full UI redesign or premature microservices split into a container replatform wave.",
        ],
      },
      {
        id: "choose-component-strategies",
        heading: "2. Assign a clear 7R-style strategy per component",
        paragraphs: [
          "Pick strategies at the component level (service, worker, database, queue, pipeline, frontend), not the entire company level. Explain the concrete reason in one sentence:",
        ],
        bullets: [
          "Rehost: Move as-is with the current runtime when speed matters and code is already healthy or awaiting later refactoring.",
          "Replatform: Shift to a managed service (managed PostgreSQL, container runtime, managed queue) to reduce undifferentiated ops without rewriting core business logic.",
          "Refactor: Modify code and architecture deliberately — typically required to break circular dependencies, adapt cloud IAM/access rules or eliminate local state.",
          "Repurchase: Replace custom commodity software with a SaaS product — always a human business decision.",
          "Retain: Keep existing cloud-native services or regulated/local workloads untouched for now.",
          "Retire: Decommission unused jobs or endpoints once telemetry confirms zero consumers.",
        ],
      },
      {
        id: "sequence-waves-and-cycles",
        heading: "3. Build dependency waves and isolate cycles",
        paragraphs: [
          "Order prerequisites ahead of consumers. Foundations (private networking, identity, secret management, databases, queues and upstream data ingestion) belong in earlier waves than stateless APIs and frontends that depend on them.",
          "Explicitly group circular dependencies (strongly connected components). If Service A calls Service B and Service B calls Service A synchronously, pretend-splitting them into Wave 2 and Wave 3 creates broken releases. Put them in the same wave with a task to break the cycle — or keep them together until an interface boundary exists.",
        ],
        code: {
          label: "Recommended component row inside your migration plan",
          content: `Component   Wave  Strategy    Size  Key Risk                      Preflight Check
----------  ----  ----------  ----  ----------------------------  ----------------------------------------
postgres    1     replatform  M     Persistent data cutover       Restore backup & compare row counts
orders-api  2     refactor    L     Cycle with billing-svc        Break shared DB writes & test contracts
etl-daily   2     replatform  M     Missing or duplicate rows     Run small batch twice; verify identical
web-portal  3     replatform  S     Broken links / auth cookies   Verify routes, TLS, CORS and sign-in`,
        },
      },
      {
        id: "transparent-sizing-and-risks",
        heading: "4. Use simple, auditable relative sizing",
        paragraphs: [
          "False precision in month-long estimates erodes trust immediately. Start with transparent relative sizing rules (S, M, L) derived directly from observable traits — for instance, Small for stateless components with no dependencies, Medium for stateful stores, queues or single-dependency services, and Large for components with circular dependencies or three or more upstream links.",
          "Pair every component with its top concrete risk (lost or duplicate messages, overlapping cron runs, broken TLS/auth, policy drift) and a single preflight check engineers must complete before cutover.",
        ],
      },
      {
        id: "baseline-iac-and-security",
        heading: "5. Prepare baseline IaC safely before provisioning",
        paragraphs: [
          "Standardize infrastructure blueprints early using pinned Terraform provider versions, private networking, secret-manager placeholders and explicit tags. Never copy arbitrary strings from legacy repositories directly into IaC templates, and remember that starter templates are review artifacts — not production-ready deployments. Every VPC range, subnet, encryption rule, backup policy, IAM scope and quota requires human validation.",
        ],
      },
      {
        id: "governance-and-history",
        heading: "6. Add lightweight versioning and human approvals",
        checklist: [
          "Record the source revision, target version and rollback image for each wave.",
          "Assign a named owner to each dependency and decision point.",
          "Rehearse the recovery steps and attach the evidence before approval.",
        ],
        paragraphs: [
          "Plans evolve as discovery uncovers hidden dependencies. Keep drafts editable with conflict protection so teammates do not overwrite one another's wave adjustments. When a plan version is ready for execution, require an explicit human approval with a written reason and preserve previous versions for history.",
          "Finally, pair the plan with exportable artifacts your team already uses: Markdown inside your engineering repo, CSV for program tracking and baseline HCL files for infrastructure review.",
        ],
      },
    ],
    howProductHelps: {
      intro:
        "AI Software Modernizer turns your latest review graph and data-pipeline dependencies into a versioned, editable migration plan for AWS, Azure or Google Cloud.",
      points: [
        "Automatically detects circular dependencies (strongly connected components) and orders prerequisite components ahead of consumers into numbered waves; manual edits that violate order trigger warnings.",
        "Assigns editable 7R-style strategies, relative S/M/L sizing rules, risk notes and manual preflight checks without making automatic retire or purchase decisions.",
        "Uses revision checks on drafts, requires a typed reason for human approval (API keys cannot edit or approve plans), logs actions in the append-only audit trail and keeps prior plan versions.",
        "Exports Markdown, CSV and ZIP archives built purely from pinned local Terraform starter templates (AWS 5.100.0, AzureRM 4.30.0, Google 6.40.0) without interpolating customer repository strings.",
      ],
      primaryProductPath: "/product/migration-plans/",
      primaryProductLabel: "Explore migration plans",
    },
    relatedGuideSlugs: [
      "assessing-a-legacy-codebase",
      "strangler-fig-migration",
      "modernising-etl-data-pipelines",
    ],
    relatedProductPaths: [
      { path: "/product/migration-plans/", label: "Migration plans & Terraform starters" },
      { path: "/product/data-pipelines/", label: "Data-pipeline lineage" },
      { path: "/product/code-review/", label: "Static & AI-assisted code review" },
    ],
  },
];
