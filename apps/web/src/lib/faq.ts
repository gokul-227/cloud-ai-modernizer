import type { PublicPagePath } from "@/lib/publicPages";

export type FaqItem = {
  question: string;
  answer: string;
  link?: { label: string; href: PublicPagePath };
};

export type FaqGroup = {
  title: string;
  items: FaqItem[];
};

export const FAQ_GROUPS: FaqGroup[] = [
  {
    title: "Getting started and pricing",
    items: [
      {
        question: "How much does AI Software Modernizer cost during launch?",
        answer:
          "EUR 0 during launch with no payment card required. You bring your own AI provider key for AI-assisted sections, and any charges from that provider are billed directly by them. Static analysis remains available without a provider key.",
        link: { label: "See pricing details", href: "/pricing/" },
      },
      {
        question: "Is there a free AI trial if I do not have a provider key yet?",
        answer:
          "Yes. The free trial includes 3 AI-assisted reviews per person. After that, add your own AI provider key; static analysis stays free. The trial is shared by all organizations you create, and one person can own up to 5 organizations.",
        link: { label: "Learn about BYO AI keys", href: "/product/bring-your-own-ai-key/" },
      },
      {
        question: "Can I start with just an idea or requirements document?",
        answer:
          "Yes. You can paste a brief, requirements or user stories and select the idea stage. The requirements analyzer checks for missing sections such as target users, acceptance criteria, non-functional targets and ambiguous wording, and proposes an initial design.",
      },
      {
        question: "Do I need a cloud account to use AI Software Modernizer?",
        answer:
          "No. You can run reviews, inspect architecture maps, compare AWS, Azure and Google Cloud service mappings and generate migration plans using only your code or requirements. Cloud inventory connectors are optional and read-only.",
      },
    ],
  },
  {
    title: "Code review and analysis",
    items: [
      {
        question: "Do you execute, install or build my source code?",
        answer:
          "No. Every analyzer is pure static analysis over a read-only snapshot. Your code is never executed, imported or built, and Helm or Jinja templates are not rendered.",
        link: { label: "Read how code review works", href: "/product/code-review/" },
      },
      {
        question: "Which languages and ecosystems are supported?",
        answer:
          "Repository indexing parses Python via AST and extracts declarations with static patterns for JavaScript, TypeScript, Java, Go and C#. Intra-file security flow rules cover JS/TS, Python, Java/Kotlin, Go, PHP and Ruby. Dependency checks via OSV.dev cover PyPI, npm, Maven, RubyGems, NuGet, Go, Packagist and crates.io.",
      },
      {
        question: "What leaves the platform during dependency vulnerability checks?",
        answer:
          "Only ecosystem, package name and resolved version are queried against the public OSV.dev API (when enabled). Source code is never sent to OSV.dev. Unresolved version ranges are reported in coverage as not analysed rather than guessed.",
      },
      {
        question: "Will a review modify my repository or deploy infrastructure?",
        answer:
          "No. A review produces a report and optional migration plan drafts with starter Terraform files. The generated Terraform is a baseline for human review — nothing is applied, merged or deployed automatically.",
        link: { label: "Explore migration plans", href: "/product/migration-plans/" },
      },
      {
        question: "Are cost findings real cloud bills or estimates?",
        answer:
          "No prices are invented. Cost findings identify structural cost drivers (such as missing autoscaling schedules, oversized base images or always-on resources) and relative levels (lower, similar or higher) with file evidence.",
      },
    ],
  },
  {
    title: "Data pipelines and integrations",
    items: [
      {
        question: "Which data engineering tools does the pipeline analyzer inspect?",
        answer:
          "It performs bounded static extraction across Airflow DAGs and tasks, dbt models and schema tests, PySpark and Scala Spark jobs, SQL statements, Python Kafka clients, Azure Data Factory JSON/Terraform definitions, Google Dataflow definitions and Redshift, BigQuery and Snowflake warehouse resources.",
        link: { label: "Explore data-pipeline analysis", href: "/product/data-pipelines/" },
      },
      {
        question: "Which integrations work right out of the box?",
        answer:
          "Four inputs work immediately: uploading a .zip archive, importing a public Git snapshot URL (GitHub, GitLab or Bitbucket), installing the read-only GitHub App for private repositories and connecting an MCP client with an API key. Slack, Jira, Linear, AWS, Azure and Google Cloud connectors are implemented in code but require platform setup and live verification.",
        link: { label: "Check integration statuses", href: "/product/integrations/" },
      },
      {
        question: "Can I use AI Software Modernizer from an MCP client?",
        answer:
          "Yes. The MCP server exposes scoped tools using the same RBAC permissions and PostgreSQL row-level security as the REST API: list projects, list reviews, get review, list findings, start review and update finding status.",
      },
    ],
  },
  {
    title: "Security, privacy and BYO AI keys",
    items: [
      {
        question: "How is tenant data isolated between organizations?",
        answer:
          "Tenant isolation is enforced twice: application-level permission checks and PostgreSQL Row-Level Security (RLS). Every tenant table includes organization_id, and each database transaction binds app.org_id and app.user_id using SET LOCAL semantics.",
        link: { label: "Review security controls", href: "/security/" },
      },
      {
        question: "How are my AI provider keys stored and protected?",
        answer:
          "Organization AI keys are encrypted at rest with Fernet. API responses only report whether a key is set and its final four characters, and audit events never include key values. Changing a provider kind or base URL never transfers an existing saved key.",
      },
      {
        question: "What protects custom AI endpoints against SSRF?",
        answer:
          "Organization endpoints must use public HTTPS by default with no embedded credentials, queries, fragments or special characters. DNS is resolved once per request, all returned addresses are validated as global non-reserved IPs (blocking loopback, link-local, multicast, private ranges and Azure metadata IP 168.63.129.16), connections are pinned to the checked address with TLS SNI preserved, and redirects and environment proxies are disabled.",
      },
      {
        question: "Do you hold compliance audits or third-party attestations?",
        answer:
          "No compliance attestations are claimed. Our security page documents only the technical controls implemented directly in the repository, such as RLS, encrypted keys, SSRF protections, rate limiting and the hash-chained audit log.",
      },
      {
        question: "Who can I contact about data or security questions?",
        answer:
          "Write to contact@ai-software-modernizer.com for questions about data handling, deletion or security disclosures.",
        link: { label: "Read the privacy notice", href: "/privacy/" },
      },
    ],
  },
];

export const ALL_FAQ_ITEMS: FaqItem[] = FAQ_GROUPS.flatMap((group) => group.items);
