import type { Guide } from "./types";

export const GUIDES_PART_1: Guide[] = [
  {
    slug: "assessing-a-legacy-codebase",
    faq: [
      { question: "Which systems belong in the inventory?", answer: "Include jobs, shared databases and external dependencies even when a different team deploys them. Name an owner for each handoff." },
    ],
    path: "/guides/assessing-a-legacy-codebase/",
    title: "Assessing a legacy codebase",
    headline: "Assessing a Legacy Codebase Before Migration",
    summary:
      "Step-by-step framework for auditing architecture, data stores, security flows, dependencies and deployment config before a cloud migration.",
    category: "Assessment",
    datePublished: "2026-12-19",
    readingMinutes: 7,
    keywords: [
      "legacy codebase assessment",
      "cloud migration readiness",
      "architecture discovery",
      "technical debt audit",
    ],
    intro: [
      "Most cloud migration delays start before a single server moves. Teams estimate from outdated architecture diagrams, discover hidden databases or cron jobs halfway through execution, and hit surprise dependency blockers during cutover.",
      "A disciplined pre-migration assessment replaces guesswork with verifiable evidence from the repository itself. You do not need to run the application in production or buy expensive discovery tools to uncover the structural risks that shape your timeline, target cloud design and wave order.",
    ],
    sections: [
      {
        id: "inventory-runtime-and-build",
        heading: "1. Inventory every deployable unit, runtime and build file",
        paragraphs: [
          "Start by mapping what actually ships, not just the folders inside the monorepo or multi-repo workspace. A repository that appears to be one web application often hides worker processes, scheduled batch scripts, reverse proxies, CLI admin tools and embedded database migrations.",
          "Pay special attention to version pins across languages, Docker base images and infrastructure tooling. Floating tags such as python:latest or unpinned package ranges turn a migration into a moving target because rebuilds pull different binaries than production currently runs.",
        ],
        checklist: [
          "List every Dockerfile, Docker Compose service, Kubernetes workload, Helm chart, Procfile, Terraform root and serverless template.",
          "Record exact runtime majors (Python, Node.js, Java, .NET, Go, PHP, Ruby) and flag any end-of-life releases.",
          "Separate active production code from vendored libraries, generated files, sample apps and test fixtures.",
          "Identify background jobs, message consumers and cron schedules that share the same repository as an API.",
        ],
      },
      {
        id: "map-architecture-and-data",
        heading: "2. Map services, data stores and implicit coupling",
        paragraphs: [
          "Diagrams drawn during onboarding rarely match what runs three years later. Combine declared connections (Compose depends_on, Kubernetes services, ingress rules, Terraform references) with inferred connections (database drivers, queue clients, outbound hostnames and environment variable names) to build an evidence-backed component graph.",
          "Look closely at circular dependencies and shared state. Two services that call each other synchronously or write to the same SQL tables cannot be migrated independently without either breaking the cycle first or accepting a coordinated cutover window.",
        ],
        bullets: [
          "Stateful stores (PostgreSQL, MySQL, SQL Server, MongoDB, Redis, Kafka, object storage, local SQLite files) determine whether a component can move cleanly behind a load balancer.",
          "Local filesystem writes, sticky sessions and in-process caches are common blockers when shifting from virtual machines to containers or managed serverless runtimes.",
          "Environment variable names reveal external dependencies (payment gateways, identity providers, internal RPC hosts, SMTP relays) without exposing secret values.",
        ],
      },
      {
        id: "audit-security-and-ops-gaps",
        heading: "3. Check security flows and non-functional gaps early",
        paragraphs: [
          "Moving an application to the cloud does not fix application vulnerabilities — and exposing a previously internal service behind a cloud ingress often widens its attack surface. Run targeted static checks for injection sinks, SSRF, path traversal, weak cryptography, disabled TLS verification, permissive CORS with credentials and hard-coded secrets before you design network boundaries.",
          "At the same time, capture operational gaps that affect reliability on managed platforms: single-replica workloads, missing liveness or readiness probes, self-hosted data containers running alongside app code, committed .env files, missing backup settings and container images running as root.",
        ],
        code: {
          label: "Example assessment scoring rubric",
          content: `Area                  Evidence to gather                         Blocker if missing?
--------------------  -----------------------------------------  -------------------
Runtime & EOL         Dockerfile tags, lockfiles, .tool-versions Yes (security/build)
Data & state          ORM models, DB drivers, local disk writes  Yes (cutover risk)
Service coupling      Sync calls, shared DBs, dependency cycles  Yes (wave order)
Secrets & config      Env var names, committed .env, URL creds   Yes (exposure risk)
Operational posture   Health checks, replicas, Helm limits/PDB   Medium (hardening)`,
        },
      },
      {
        id: "evaluate-dependencies-and-debt",
        heading: "4. Triage dependencies and maintainability hotspots",
        paragraphs: [
          "Not every old library blocks a migration, and not every advisory matters equally. Separate lockfile-pinned packages (whose exact versions you can match against public advisory databases such as OSV.dev) from unresolvable version ranges that require a full build to expand.",
          "For maintainability, track oversized files, deeply nested functions, duplicated logic blocks and high-density TODO/FIXME/HACK comments. Those files are the most likely places for regressions when you refactor authentication, configuration loading or database clients for the target cloud.",
        ],
        bullets: [
          "Flag packages with known critical or high advisories, noting whether they live in runtime code or development tooling.",
          "Identify libraries tied to a single OS, CPU architecture or legacy runtime version (native C extensions, COM interop, Java 8 internal APIs).",
          "Record where automated tests are absent on core business workflows so you know where to write characterization tests before refactoring.",
        ],
      },
      {
        id: "turn-findings-into-decisions",
        heading: "5. Translate evidence into a cloud strategy per component",
        paragraphs: [
          "An assessment only pays off when it informs concrete engineering choices. Avoid assigning one blanket strategy to an entire estate. A stateless API on modern Node.js or Python may be a straightforward container replatform, while a tightly coupled legacy monolith with embedded state may need to be rehosted briefly while seams are extracted, and a reporting batch job may belong on a managed scheduler.",
          "Document assumptions, unknowns and cost drivers alongside each recommendation. Instead of guessing monthly dollar bills from incomplete usage metrics, call out structural drivers such as always-on non-production environments, oversized container images, missing autoscaling schedules and redundant self-managed data stores.",
        ],
      },
      {
        id: "common-pitfalls",
        heading: "6. Common assessment mistakes to avoid",
        bullets: [
          "Running untrusted legacy build scripts directly on an engineer's laptop or shared CI host before inspecting what they fetch or execute.",
          "Treating missing documentation as permission to skip data-pipeline or cron repositories — batch jobs often hide critical upstream dependencies.",
          "Mixing committed secrets into pasted tickets or AI prompts. Always redact credentials and inspect environment variable names only.",
          "Turning a two-week assessment into a six-month architecture committee. Time-box discovery, label unverified assumptions clearly and refine them as Wave 1 ships.",
        ],
      },
    ],
    howProductHelps: {
      intro:
        "AI Software Modernizer automates the read-only discovery phase from a .zip upload or public Git URL snapshot — without installing dependencies, building or running your code.",
      points: [
        "Static analyzers inspect architecture (Compose, Kubernetes, Helm, Terraform, CloudFormation, Bicep, Pulumi), containers and runtime EOL, intra-file security flows, OSV.dev dependency advisories, code quality, requirements and structural cost drivers.",
        "Repository intelligence builds a searchable static index across Python (AST) plus JS, TS, Java, Go and C#, with source-pinned file previews and line-cited module wiki pages.",
        "Multi-cloud mapping compares AWS, Azure and Google Cloud service equivalents deterministically (no AI required), and optional BYO AI narrative summarizes trade-offs with relative cost notes instead of invented prices.",
        "The output feeds directly into migration plans, grouping circular dependencies and sequencing waves for human review.",
      ],
      primaryProductPath: "/product/code-review/",
      primaryProductLabel: "Explore static code review",
    },
    relatedGuideSlugs: [
      "writing-a-migration-plan",
      "strangler-fig-migration",
      "dependency-and-vulnerability-triage",
    ],
    relatedProductPaths: [
      { path: "/product/code-review/", label: "Static & AI-assisted code review" },
      { path: "/product/repository-intelligence/", label: "Repository intelligence & code map" },
      { path: "/product/migration-plans/", label: "Migration plans & waves" },
    ],
  },
  {
    slug: "strangler-fig-migration",
    faq: [
      { question: "How do we move from a monolith to services?", answer: "Extract one capability with its own tests and a clear data owner. Route a small set of requests through it and retain a way back before moving another capability." },
      { question: "Should every module become a service?", answer: "No. Keep modules together where they share a transaction or always change together. Extract a service only when independent operation solves a concrete problem." },
    ],
    path: "/guides/strangler-fig-migration/",
    title: "Strangler-fig migration guide",
    headline: "Planning a Strangler-Fig Migration Without Rewrites",
    summary:
      "How to carve out seams, route traffic safely, decouple shared data stores and sequence releases during an incremental strangler-fig migration.",
    category: "Architecture",
    datePublished: "2026-12-19",
    readingMinutes: 8,
    keywords: [
      "strangler fig migration",
      "incremental legacy modernization",
      "monolith to cloud",
      "zero downtime migration",
    ],
    intro: [
      "Big-bang rewrites fail for a predictable reason: the business keeps evolving the legacy system while the replacement team spends months trying to catch up to feature parity. By cutover day, the rewrite is already behind, risky to switch over and impossible to roll back cleanly.",
      "The strangler-fig pattern replaces legacy behaviour piece by piece behind a stable routing layer. Both systems run in parallel until the legacy path serves zero traffic and can be retired with evidence. Here is how to design and execute one without stalling delivery.",
    ],
    sections: [
      {
        id: "choose-the-right-seams",
        heading: "1. Moving from a monolith to services — find seams that align with traffic and risk",
        paragraphs: [
          "The best first slice is rarely the most complex core domain and rarely a trivial static page that proves nothing. Pick a bounded capability with clear inputs and outputs, moderate traffic, measurable business value and minimal shared database writes — for example, PDF generation, notification dispatch, webhook ingestion, a read-only search endpoint or user authentication callbacks.",
          "Map call graphs and code imports before choosing the seam. If a candidate module imports ten internal helpers, mutates global request state and participates in a circular dependency with billing, untangle those references first or select a cleaner outer edge.",
        ],
        checklist: [
          "Verify clear entry points (HTTP routes, gRPC methods, queue consumers or scheduled triggers).",
          "Confirm whether the slice owns its writes or mutates tables shared by multiple legacy modules.",
          "List every synchronous dependency and downstream webhook the slice triggers.",
          "Pick a slice small enough to ship, observe and validate in production within weeks, not quarters.",
        ],
      },
      {
        id: "introduce-routing-facade",
        heading: "2. Put a thin interception facade in front of the monolith",
        paragraphs: [
          "Before migrating business logic, place an explicit routing layer (reverse proxy, API gateway, ingress controller or feature-flagged application adapter) in front of the legacy entrypoint. At first, 100% of traffic passes straight through unchanged. That lets you validate latency, headers, TLS termination, request IDs and logging independently of any code rewrite.",
          "Keep business rules out of the routing layer. The facade should only inspect stable attributes — URL path, HTTP method, header, tenant ID or percentage bucket — and route cleanly to either the legacy origin or the new service.",
        ],
        code: {
          label: "Illustrative incremental routing progression",
          content: `Stage 1 (Baseline)   : 100% /api/invoices/*  -> legacy-monolith
Stage 2 (Shadow)     : 100% -> legacy-monolith; async mirror GETs -> new-service (compare responses)
Stage 3 (Canary)     :   5% internal/test tenants -> new-service; 95% -> legacy-monolith
Stage 4 (Ramp)       :  25% -> 50% -> 100% -> new-service (monitor error rate & p95 latency)
Stage 5 (Retire)     : Keep route fallback ready for agreed bake window, then remove legacy handler`,
        },
      },
      {
        id: "handle-data-ownership",
        heading: "3. Solve shared data ownership explicitly",
        paragraphs: [
          "Traffic routing is the easy half of a strangler-fig migration; shared databases are the hard half. Two systems blindly issuing conflicting updates to the same tables will eventually corrupt state.",
          "Choose one explicit transition pattern per table or aggregate rather than mixing them ad hoc:",
        ],
        bullets: [
          "API-mediated access: Keep the legacy system as the single writer temporarily; the new service reads and writes through a versioned internal API until the data store moves.",
          "Expand-and-contract schema changes: Add new columns or tables alongside old ones, dual-write with reconciliation checks, backfill historical rows, switch reads, then drop legacy columns only after rollback is no longer needed.",
          "Change data capture (CDC) or outbox events: Emit committed writes from the current owner into a stream or queue so the new service maintains its own read model without polling or sharing foreign keys.",
          "Avoid bidirectional synchronous dual-writes across two databases unless you have explicit conflict resolution and idempotency keys.",
        ],
      },
      {
        id: "parity-and-rollback",
        heading: "4. Verify parity before shifting real writes",
        paragraphs: [
          "For read-heavy paths, shadow traffic lets you compare legacy and new responses side by side without risking customer output. Normalize volatile fields such as timestamps, generated UUIDs or key ordering before diffing payloads.",
          "For state-changing endpoints, rely on characterization tests captured from real edge cases, idempotent request keys and fast rollback switches. Every stage must have a documented exit trigger (error rate, latency, queue lag or data mismatch count) and a pre-tested command to flip traffic back to the legacy path in under a minute.",
        ],
      },
      {
        id: "retire-legacy-code",
        heading: "5. Prevent the permanent hybrid trap",
        paragraphs: [
          "The main failure mode of strangler-fig migrations is stopping at 70% complete. Now the team pays to operate both architectures, maintain the facade and onboard engineers into two stacks indefinitely.",
          "Bake decommissioning into the definition of done for every wave. Track zero-hit telemetry on legacy routes, revoke unused credentials, archive replaced tables after the retention window and delete dead code paths inside the monolith so the codebase visibly shrinks after each milestone.",
        ],
      },
      {
        id: "security-during-coexistence",
        heading: "6. Keep authentication and network boundaries consistent",
        paragraphs: [
          "Running old and new stacks side by side creates temporary seams that attackers love: mismatched CORS policies, inconsistent JWT verification, duplicated session cookies or internal endpoints exposed through the new cloud gateway.",
          "Enforce a single source of truth for identity verification at the edge where practical, propagate signed context or validated tokens consistently, and run static security checks on every newly extracted service before routing production traffic to it.",
        ],
      },
    ],
    howProductHelps: {
      intro:
        "AI Software Modernizer helps engineering teams spot viable seams, detect circular dependencies and sequence strangler-fig waves from static repository evidence.",
      points: [
        "Architecture extraction builds a component graph of services, routes, queues, data stores and inferred dependencies so you can inspect blast radius before picking a first slice.",
        "Migration plans run strongly connected component detection to flag circular dependencies that must be broken before splitting releases.",
        "Each component gets an editable 7R-style strategy (rehost, replatform, refactor, repurchase, retire, retain), relative sizing (S/M/L), risk note and manual preflight check.",
        "Repository intelligence lets engineers explore unfamiliar legacy modules with line-cited wiki pages and search across Python, JS, TS, Java, Go and C#.",
      ],
      primaryProductPath: "/product/migration-plans/",
      primaryProductLabel: "Explore migration plans",
    },
    relatedGuideSlugs: [
      "assessing-a-legacy-codebase",
      "writing-a-migration-plan",
      "modernising-etl-data-pipelines",
    ],
    relatedProductPaths: [
      { path: "/product/migration-plans/", label: "Wave sequencing & Terraform starters" },
      { path: "/product/repository-intelligence/", label: "Repository intelligence" },
      { path: "/product/code-review/", label: "Static & AI-assisted code review" },
    ],
  },
  {
    slug: "python-2-to-3-checklist",
    faq: [
      { question: "Should syntax conversion come first?", answer: "Capture expected outputs first. A converted script can run successfully while integer division or implicit encoding changes its results." },
      { question: "How can we test a Python 2 file importer?", answer: "Replay anonymised byte fixtures that include invalid input and non-ASCII names. Compare accepted rows, rejected rows and output bytes on both runtimes." },
    ],
    path: "/guides/python-2-to-3-checklist/",
    title: "Python 2 to 3 upgrade checklist",
    headline: "Python 2 to Python 3 Upgrade Checklist for Teams",
    summary:
      "A practical checklist for migrating legacy Python 2 and end-of-life Python 3 services: runtime audits, typing, dependencies and rollout.",
    category: "Runtime Upgrade",
    datePublished: "2026-12-19",
    readingMinutes: 7,
    keywords: [
      "python 2 to 3 migration",
      "python upgrade checklist",
      "legacy python modernization",
      "python end of life",
    ],
    intro: [
      "If you still maintain a Python 2.7 service — or a legacy Python 3.7 to 3.9 workload approaching or past end-of-life — upgrading the runtime is usually the single highest-leverage step before moving to modern cloud containers or serverless platforms.",
      "Modern Python releases deliver security fixes, better error tracebacks, significant performance improvements and active third-party package support. This checklist breaks the upgrade into repeatable phases that avoid stalling feature work.",
    ],
    sections: [
      {
        id: "audit-environment-and-deps",
        heading: "1. Audit every interpreter, lockfile and native extension",
        paragraphs: [
          "Start by inventorying every place Python runs: Dockerfiles, CI workflows, cron jobs, Lambda/Cloud Function configs, virtual environments, supervisor scripts and Ansible playbooks. Hidden scripts on legacy VMs are frequently missed until they fail silently after an OS upgrade.",
          "Inspect dependency manifests (requirements.txt, Pipfile.lock, poetry.lock, uv.lock, pdm.lock, setup.py) and categorize packages into three groups: already compatible with your target Python 3 version, needing a major bump, or abandoned (requiring replacement or removal).",
        ],
        checklist: [
          "Pin exact target Python minor version (for example, python:3.12-slim) instead of floating tags like python:latest.",
          "Identify C-extension packages (numpy, lxml, psycopg2, cryptography, Pillow) that require updated wheels or system headers.",
          "Replace deprecated or unmaintained packages with maintained equivalents before porting syntax.",
          "Record any subprocess calls, OS package installs or shebang lines pointing explicitly to /usr/bin/python.",
        ],
      },
      {
        id: "stabilize-tests-first",
        heading: "2. Establish a safety net before converting syntax",
        paragraphs: [
          "Automated syntax converters such as 2to3 or futurize catch mechanical changes, but they cannot guess whether a byte array represents UTF-8 text or raw binary data, or whether integer division was meant to truncate.",
          "Before editing code, capture baseline behavior on the riskiest workflows: request/response snapshots, serialization outputs, database queries and cron outputs. Run existing tests in CI and note where coverage is thin around encoding, money calculations and external API clients.",
        ],
      },
      {
        id: "core-language-changes",
        heading: "3. Work through high-risk Python 2 to 3 behaviour shifts",
        paragraphs: [
          "Focus manual review on semantic changes that pass syntax checks yet break silently in production:",
        ],
        bullets: [
          "Text vs bytes (str vs bytes): Explicitly decode at I/O boundaries (sockets, files, HTTP bodies, base64, hashlib, HMAC signatures) and encode on output.",
          "Division semantics: Audit every / operator on integers. Use // explicitly for floor division (pagination offsets, batch sizing, hash buckets).",
          "Iterators and views: dict.keys(), dict.values(), dict.items(), map(), filter(), zip() and range() return lazy views or iterators instead of lists. Watch for code that indexes results, calls len(), or mutates a dict while iterating.",
          "Dictionary and comparison ordering: Remove implicit assumptions about unsorted comparisons (None < 1 raises TypeError) and custom __cmp__ methods.",
          "Removed standard-library modules: Replace urllib/urllib2/urlparse with urllib.parse and urllib.request or maintained HTTP clients; move StringIO/cStringIO to io; update ConfigParser, Queue and pickle protocols.",
          "Exceptions and metaclasses: Convert except E, e: to except E as e:, drop .message attribute lookups and review exception chaining.",
        ],
        code: {
          label: "Quick static checks to run before migration",
          content: `# Check Python 2 syntax incompatibilities using static linters (never run untrusted code)
ruff check --select E,F,UP,B,S .

# Spot common Python 2 leftovers quickly
rg -n "urllib2|cStringIO|iteritems\\(|itervalues\\(|xrange\\(|basestring|__cmp__|except .*," .

# Audit unpinned base images and legacy Python versions in Dockerfiles
rg -n "^FROM python:" --glob "*Dockerfile*" .`,
        },
      },
      {
        id: "upgrading-old-python-3",
        heading: "4. Extra checks when jumping from Python 3.7–3.9 to 3.12+",
        paragraphs: [
          "Teams moving from older Python 3 releases also hit notable changes: removal of distutils, stricter SSL/TLS defaults, deprecated asyncio.get_event_loop() patterns, changed unittest aliases (assertEquals), removed cgi/telnetlib/imp schedules in 3.13, and deprecation of datetime.utcnow() in favour of timezone-aware datetime.now(datetime.UTC).",
          "Treat these upgrades as two small steps when jumping far (for example, land dependency bumps and deprecation warning cleanups first, then switch the base image and runtime).",
        ],
      },
      {
        id: "security-and-container-hardening",
        heading: "5. Harden security and containers during the move",
        paragraphs: [
          "A runtime upgrade is the right moment to address container and dependency hygiene that would otherwise linger:",
        ],
        checklist: [
          "Run the container as a non-root user and drop unused Linux capabilities.",
          "Use multi-stage builds and slim base images so compilers and build caches do not ship to production.",
          "Pin dependency lockfiles with hashes and scan them against known vulnerability advisories.",
          "Check for unsafe deserialization (pickle, yaml.load without SafeLoader), shell=True subprocess calls and weak password hashes.",
        ],
      },
      {
        id: "rollout-and-verification",
        heading: "6. Roll out incrementally and keep rollback simple",
        paragraphs: [
          "Avoid flipping production, staging and background workers in a single release. Deploy the Python 3 build alongside Python 2 (or old 3.x) for stateless HTTP traffic using canary percentages, watch UTF-8 encoding errors, memory footprint, p95 latency and serialized cache compatibility (especially if Redis or memcached stores pickled objects shared by both versions).",
          "Decommission old pickle payloads or switch shared caches to JSON before enabling dual-version traffic. Once zero errors persist over a full business cycle, delete compatibility shims (six, __future__ imports where obsolete) so the codebase stays clean.",
        ],
      },
    ],
    howProductHelps: {
      intro:
        "AI Software Modernizer audits Python repositories statically to surface upgrade blockers, security risks and runtime hygiene issues before you switch interpreters.",
      points: [
        "Container and runtime checks flag end-of-life Python majors (including 3.9 and earlier as of late 2026), unpinned base images like python:latest and root container configurations.",
        "Dependency scanning reads pinned requirements.txt, poetry.lock, uv.lock, pdm.lock and Pipfile.lock files against OSV.dev (sending only ecosystem, package name and version).",
        "Python AST indexing maps classes, functions, methods, imports, constants and web routes with exact line numbers, while the quality analyzer flags long or high-complexity Python functions.",
        "Intra-file security flow rules catch SQL/command/code injection, SSRF, path traversal, insecure deserialization and weak cryptography.",
      ],
      primaryProductPath: "/product/code-review/",
      primaryProductLabel: "Inspect Python repos statically",
    },
    relatedGuideSlugs: [
      "dependency-and-vulnerability-triage",
      "assessing-a-legacy-codebase",
      "strangler-fig-migration",
    ],
    relatedProductPaths: [
      { path: "/product/code-review/", label: "Static & AI-assisted code review" },
      { path: "/product/repository-intelligence/", label: "Repository intelligence" },
      { path: "/product/migration-plans/", label: "Migration plans" },
    ],
  },
  {
    slug: "java-8-to-17-checklist",
    faq: [
      { question: "Can the build stay on Java 8?", answer: "An older compiler target can help test runtime compatibility. Plan a separate build upgrade so plugins and tests also run on the intended JDK." },
    ],
    path: "/guides/java-8-to-17-checklist/",
    title: "Java 8 to 17 upgrade checklist",
    headline: "Java 8 to Java 17 Upgrade Checklist for Architects",
    summary:
      "Practical Java 8 to 17 migration checklist covering modules, removed APIs, GC defaults, Spring/Jakarta updates, Maven/Gradle and container tuning.",
    category: "Runtime Upgrade",
    datePublished: "2026-12-19",
    readingMinutes: 8,
    keywords: [
      "java 8 to 17 migration",
      "jdk 17 upgrade checklist",
      "spring boot upgrade",
      "legacy java modernization",
    ],
    intro: [
      "Jumping from Java 8 to Java 17 (an LTS release) crosses nine feature releases, a major module-system boundary, removed Java EE APIs, stronger encapsulation of JDK internals and dramatically better container memory awareness.",
      "Most Java 8 applications upgrade smoothly once teams tackle build plugins, removed dependencies and reflective access flags in the right order. Use this checklist to eliminate surprises before switching production JVMs.",
    ],
    sections: [
      {
        id: "audit-build-and-deps",
        heading: "1. Inventory build tools, plugins and third-party JARs",
        paragraphs: [
          "The most common Java 8 to 17 blocker is not application code — it is outdated Maven or Gradle plugins, bytecode manipulators (older ASM, CGLIB, ByteBuddy, Mockito, JaCoCo, Lombok) or application servers that cannot read Java 17 classfile bytecode (version 61).",
          "Upgrade your build wrapper and plugins on Java 8 first, verify the build stays green, then move the target JDK.",
        ],
        checklist: [
          "Upgrade Maven (3.8+/3.9+) or Gradle (7.3+/8.x) and core plugins (compiler, surefire/failsafe, shade, jib, spotless).",
          "Update bytecode-heavy libraries: Lombok, Mockito, JaCoCo, Hibernate, Jackson and Spring/Quarkus/Micronaut.",
          "Inspect pom.xml, build.gradle and lockfiles for libraries referencing javax.* APIs removed from the JDK.",
          "Check CI runner images, Dockerfile FROM tags and production launch scripts for hard-coded JAVA_HOME paths.",
        ],
      },
      {
        id: "removed-apis-and-ee",
        heading: "2. Replace removed JDK and Java EE modules",
        paragraphs: [
          "Java 11 removed several Java EE and CORBA modules that shipped inside Java 8 by default. Projects relying on them fail to compile or throw NoClassDefFoundError at runtime until explicit dependencies are added:",
        ],
        bullets: [
          "JAXB (javax.xml.bind): Add explicit jakarta.xml.bind-api and a runtime implementation (GlassFish JAXB).",
          "JAX-WS (javax.xml.ws), JAF (javax.activation), JTA (javax.transaction) and Common Annotations (javax.annotation): Add explicit Maven/Gradle dependencies.",
          "Nashorn JavaScript engine (removed in Java 15): Migrate scripts to GraalJS or rewrite business logic directly in Java.",
          "Removed tools and legacy APIs: Check for sun.misc.BASE64Encoder (use java.util.Base64), Applet API, Security Manager deprecations, finalize() assumptions and older internal SSL/TLS APIs.",
        ],
      },
      {
        id: "module-encapsulation",
        heading: "3. Handle strong encapsulation and --add-opens flags",
        paragraphs: [
          "Java 17 strictly encapsulates internal JDK packages (sun.*, com.sun.*, java.lang, java.util internals). Older reflection-heavy libraries that call setAccessible(true) fail immediately with InaccessibleObjectException.",
          "Start by running jdeps --jdk-internals against your compiled JARs to spot direct internal references in your own code or dependencies. Prefer upgrading libraries so they no longer touch internals; reserve --add-opens flags only as temporary, explicitly tracked bridges.",
        ],
        code: {
          label: "Static discovery commands for Java 8 to 17",
          content: `# Detect internal JDK API usage without executing the application
jdeps --multi-release 17 --ignore-missing-deps --jdk-internals target/app.jar

# Check Maven/Gradle files for legacy javax EE and removed plugins
rg -n "javax\\.xml\\.bind|javax\\.xml\\.ws|javax\\.activation|nashorn|sun\\.misc" .

# Locate deprecated JVM flags in Dockerfiles and startup scripts
rg -n "PermSize|UseConcMarkSweepGC|PrintGCDateStamps|UseGCLogFileRotation" .`,
        },
      },
      {
        id: "gc-and-jvm-flags",
        heading: "4. Update garbage collection and container JVM flags",
        paragraphs: [
          "Java 8 startup scripts routinely carry flags that were removed or changed meaning in Java 17 — causing the JVM to refuse to start before your code executes:",
        ],
        bullets: [
          "CMS GC (-XX:+UseConcMarkSweepGC) was removed in Java 14. Evaluate G1GC (the default in Java 17), ZGC for low-latency heaps, or ParallelGC for throughput batch jobs.",
          "Legacy GC logging flags (-XX:+PrintGCDetails, -XX:+PrintGCDateStamps, -Xloggc:) were replaced by unified logging (-Xlog:gc*:file=...:time,uptime,level,tags).",
          "Container awareness is built in on Java 17: replace brittle hard-coded -Xmx flags with -XX:MaxRAMPercentage=75.0 (verified under realistic container memory limits).",
          "Remove obsolete PermGen flags (-XX:PermSize, -XX:MaxPermSize) and review TLS 1.3 / disabled legacy cipher suites (TLS 1.0/1.1 disabled by default).",
        ],
      },
      {
        id: "frameworks-and-jakarta",
        heading: "5. Plan framework and Jakarta namespace transitions separately",
        paragraphs: [
          "Resist the temptation to combine JDK 8→17, Spring Boot 2→3 (javax.* to jakarta.*) and a cloud lift-and-shift inside one giant pull request. Separating them keeps failures isolatable:",
        ],
        bullets: [
          "Step A: Upgrade plugins, remove deprecated APIs and reach green tests on Java 8.",
          "Step B: Switch compilation and runtime to Java 17 LTS (for example, keeping Spring Boot 2.7 temporarily if you need a clean checkpoint).",
          "Step C: Move to Spring Boot 3.x / Jakarta EE 9+ or plan Java 21 LTS as a dedicated subsequent milestone.",
        ],
      },
      {
        id: "security-and-rollout",
        heading: "6. Test cryptography, time zones and staged rollout",
        paragraphs: [
          "Subtle runtime regressions appear around locale data (CLDR became the default locale provider in Java 9, altering date/currency formatting strings), stricter TLS defaults for outbound HTTPS clients and updated regex or XML parser behaviour.",
          "Run contract and serialization tests comparing outputs from Java 8 and Java 17, roll out to staging with representative heap pressure, and deploy via canary pods or instances while monitoring GC pauses, RSS memory, CPU throttling and TLS handshake failures.",
        ],
      },
    ],
    howProductHelps: {
      intro:
        "AI Software Modernizer scans Java repositories statically to surface dependency advisories, architecture coupling and container issues before you touch JVM flags.",
      points: [
        "Dependency checks inspect pom.xml, build.gradle and Gradle lockfiles against OSV.dev (querying only ecosystem, package name and version — never source code), flagging unresolved property ranges honestly.",
        "Java and Kotlin static patterns index classes, declarations and imports while intra-file security flow rules scan for SQL/command injection, SSRF, path traversal, insecure deserialization and weak ciphers.",
        "Dockerfile and Kubernetes analyzers flag unpinned base tags, root containers and missing resource/probe configuration alongside multi-cloud target suggestions for AWS, Azure and Google Cloud.",
      ],
      primaryProductPath: "/product/code-review/",
      primaryProductLabel: "Explore code review",
    },
    relatedGuideSlugs: [
      "dependency-and-vulnerability-triage",
      "assessing-a-legacy-codebase",
      "writing-a-migration-plan",
    ],
    relatedProductPaths: [
      { path: "/product/code-review/", label: "Static & AI-assisted code review" },
      { path: "/product/migration-plans/", label: "Migration plans & waves" },
      { path: "/product/repository-intelligence/", label: "Repository intelligence" },
    ],
  },
];
