import type { PublicPagePath } from "@/lib/publicPages";

export type ProductCapability = {
  path: PublicPagePath;
  label: string;
  shortTitle: string;
  summary: string;
  highlights: string[];
};

export const PRODUCT_CAPABILITIES: ProductCapability[] = [
  {
    path: "/product/code-review/",
    label: "Code review",
    shortTitle: "Static & AI-assisted code review",
    summary:
      "Read-only analysis across security flows, known vulnerabilities via OSV.dev, architecture gaps, IaC, code quality, requirements and cost drivers.",
    highlights: [
      "Never executes, installs or builds your code",
      "Intra-file taint tracking across JS/TS, Python, Java, Kotlin, Go, PHP and Ruby",
      "Lockfile and manifest checks across 8 package ecosystems",
    ],
  },
  {
    path: "/product/migration-plans/",
    label: "Migration plans",
    shortTitle: "Wave sequencing & Terraform starters",
    summary:
      "Order components into dependency waves, isolate circular dependencies, assign 7R-style strategies and export Markdown, CSV or starter HCL archives.",
    highlights: [
      "Strongly connected components detect dependency cycles",
      "Revision-checked drafts with audited approval reason",
      "Pinned AWS, Azure and Google Cloud baseline Terraform templates",
    ],
  },
  {
    path: "/product/repository-intelligence/",
    label: "Repository intelligence",
    shortTitle: "Files, code map, wiki & Q&A",
    summary:
      "Browse uploaded archives, search static declarations across six languages, inspect line-cited wiki pages and ask questions grounded in indexed facts.",
    highlights: [
      "Python AST plus pattern extraction for JS, TS, Java, Go and C#",
      "Source-pinned links back to file paths and line numbers",
      "Deterministic fallback when no AI provider is configured",
    ],
  },
  {
    path: "/product/data-pipelines/",
    label: "Data pipelines",
    shortTitle: "Pipeline discovery & lineage",
    summary:
      "Inspect Airflow DAGs, dbt models, PySpark/Scala jobs, SQL, Kafka clients, Azure Data Factory definitions and Dataflow configs without running them.",
    highlights: [
      "Directed read and write lineage linked to source lines",
      "Detects missing dbt schema tests and credentialed URLs",
      "Feeds prerequisite edges into migration wave planning",
    ],
  },
  {
    path: "/product/integrations/",
    label: "Integrations",
    shortTitle: "Connectors & MCP server",
    summary:
      "Transparent status across built-in sources, optional connectors that need platform setup and planned tools — no hidden placeholders.",
    highlights: [
      "Available now: .zip upload, public Git URL, read-only GitHub App and MCP server",
      "Implemented, pending setup: Slack, Jira, Linear, AWS, Azure, GCP",
      "Read-only cloud roles by default; Azure and GCP remain unverified",
    ],
  },
  {
    path: "/product/bring-your-own-ai-key/",
    label: "BYO AI key",
    shortTitle: "Encrypted provider keys & trial",
    summary:
      "Use up to three OpenAI-compatible AI providers per organization in priority order, with Fernet encryption, SSRF protections and a 3-review trial.",
    highlights: [
      "Supports OpenAI, Groq, OpenRouter, Together, Mistral, Azure, Gemini, custom HTTPS and Ollama",
      "Keys encrypted at rest and masked to the last four characters",
      "Static checks keep running if no provider key is configured",
    ],
  },
];
