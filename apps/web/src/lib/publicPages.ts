import type { Metadata } from "next";

export const origin = "https://ai-software-modernizer.com";
export const BRAND_NAME = "AI Software Modernizer";
export const CONTACT_EMAIL = "contact@ai-software-modernizer.com";
/** Our public page on LinkedIn: in the footer and in the structured data. */
export const LINKEDIN_URL = "https://www.linkedin.com/company/ai-software-modernizer/";
/** Public service status (uptime monitor), run by the operator outside this app. */
export const STATUS_URL = "https://admin.ai-software-modernizer.com/status";
export const DEFAULT_LASTMOD = "2026-12-19";

export type PublicPageConfig = {
  path: string;
  title: string;
  description: string;
  absoluteTitle?: boolean;
  lastModified: string;
  changeFrequency: "weekly" | "monthly" | "yearly";
  priority: number;
};

export const publicPageEntries = [
  {
    path: "/contact/",
    title: "Contact",
    description: "Contact the AI Software Modernizer team for product help, security reports and data deletion requests.",
    lastModified: "2027-01-01",
    changeFrequency: "yearly",
    priority: 0.4,
  },
  {
    path: "/",
    title: "AI Software Modernizer · Legacy code review and migration",
    description:
      "Review legacy code, map your architecture and compare AWS, Azure or Google Cloud options before migrating. Free during launch with your own AI key.",
    absoluteTitle: true,
    lastModified: "2027-01-01",
    changeFrequency: "weekly",
    priority: 1.0,
  },
  {
    path: "/login/",
    title: "Sign in or sign up",
    description:
      "Sign in or create your AI Software Modernizer workspace to run static code reviews, map architecture and plan cloud migrations.",
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.6,
  },
  {
    path: "/quick-scan/",
    title: "Legacy code quick scan",
    description: "Check legacy syntax, frameworks and old dependency versions in your browser. No uploads, sign-in or AI key. Share a code-free summary.",
    lastModified: "2027-01-01",
    changeFrequency: "monthly",
    priority: 0.9,
  },
  {
    path: "/pricing/",
    title: "Pricing",
    description:
      "EUR 0 during launch with no payment card required. Bring your own AI key or use the 3-review free AI trial; static checks keep working.",
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/terms/",
    title: "Terms",
    description:
      "Usage terms for AI Software Modernizer: permissions for uploaded code, keeping secrets out of uploads and reviewing AI-assisted suggestions.",
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "yearly",
    priority: 0.3,
  },
  {
    path: "/impressum/",
    title: "Contact and legal notice",
    description: "Who runs AI Software Modernizer and how to contact them by email, including security reports.",
    lastModified: "2026-12-24",
    changeFrequency: "yearly",
    priority: 0.3,
  },
  {
    path: "/privacy/",
    title: "Privacy notice",
    description:
      "How AI Software Modernizer handles sign-in, stored project material, AI provider requests and contact details for data questions.",
    lastModified: "2027-01-01",
    changeFrequency: "yearly",
    priority: 0.3,
  },
  {
    path: "/product/",
    title: "Product Overview | AI Software Modernizer",
    description:
      "Explore static code review, repository intelligence, migration wave planning, data-pipeline analysis, integrations and BYO AI keys.",
    absoluteTitle: true,
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "weekly",
    priority: 0.9,
  },
  {
    path: "/product/code-review/",
    title: "Static Code Review & Risk Analysis | AI Software Modernizer",
    description:
      "Read-only static and AI-assisted code reviews covering security flows, dependencies via OSV.dev, architecture, IaC, quality and cost drivers.",
    absoluteTitle: true,
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "monthly",
    priority: 0.85,
  },
  {
    path: "/product/migration-plans/",
    title: "Migration Plans & Wave Sequencing | AI Software Modernizer",
    description:
      "Group circular dependencies, sequence migration waves, pick 7R-style strategies and export Markdown, CSV or pinned Terraform starter ZIPs.",
    absoluteTitle: true,
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "monthly",
    priority: 0.85,
  },
  {
    path: "/product/repository-intelligence/",
    title: "Repository Intelligence & Code Map | AI Software Modernizer",
    description:
      "Browse uploaded archives, search indexed symbols across six languages, inspect line-cited wiki pages and ask questions grounded in your code.",
    absoluteTitle: true,
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "monthly",
    priority: 0.85,
  },
  {
    path: "/product/data-pipelines/",
    title: "Data-Pipeline Analysis & Lineage | AI Software Modernizer",
    description:
      "Static discovery for Airflow, dbt, Spark, SQL, Kafka, Azure Data Factory and Dataflow with directed read/write lineage linked to source lines.",
    absoluteTitle: true,
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "monthly",
    priority: 0.85,
  },
  {
    path: "/product/integrations/",
    title: "Integrations & MCP Server Status | AI Software Modernizer",
    description:
      "Honest status for code uploads, public Git snapshots, MCP server, GitHub App, Slack, Jira, Linear and optional read-only cloud connectors.",
    absoluteTitle: true,
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/product/bring-your-own-ai-key/",
    title: "Bring Your Own AI Key (BYOK) | AI Software Modernizer",
    description:
      "Configure up to three OpenAI-compatible AI providers with encrypted keys, fallback order and SSRF guards. Free launch includes a 3-review trial.",
    absoluteTitle: true,
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "monthly",
    priority: 0.85,
  },
  {
    path: "/security/",
    title: "Security Controls & Architecture | AI Software Modernizer",
    description:
      "Technical security controls in AI Software Modernizer: Postgres RLS tenant isolation, Fernet-encrypted keys, SSRF guards, rate limits and audit log.",
    absoluteTitle: true,
    lastModified: "2027-01-01",
    changeFrequency: "monthly",
    priority: 0.85,
  },
  {
    path: "/faq/",
    title: "Frequently Asked Questions | AI Software Modernizer",
    description:
      "Answers on read-only analysis, supported languages, BYO AI keys, the 3-review trial, cloud connectors, security controls and launch pricing.",
    absoluteTitle: true,
    lastModified: DEFAULT_LASTMOD,
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/",
    title: "Modernisation Guides for Engineers | AI Software Modernizer",
    description:
      "Practical engineering guides on legacy codebase assessment, strangler-fig migrations, runtime upgrades, ETL pipelines and dependency triage.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "weekly",
    priority: 0.9,
  },
  {
    path: "/guides/assessing-a-legacy-codebase/",
    title: "Assessing a Legacy Codebase Before Migration",
    description:
      "Step-by-step framework for auditing architecture, data stores, security flows, dependencies and deployment config before a cloud migration.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/strangler-fig-migration/",
    title: "Planning a Strangler-Fig Migration Without Rewrites",
    description:
      "How to carve out seams, route traffic safely, decouple shared data stores and sequence releases during an incremental strangler-fig migration.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/python-2-to-3-checklist/",
    title: "Python 2 to Python 3 Upgrade Checklist for Teams",
    description:
      "A practical checklist for migrating legacy Python 2 and end-of-life Python 3 services: runtime audits, typing, dependencies and rollout.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/java-8-auf-17-migrieren/",
    title: "Java 8 auf 17 migrieren",
    description: "So testen Sie Java 17 mit dem bestehenden Paket, aktualisieren Bibliotheken und Build und planen die Rückkehr zu Java 8.",
    lastModified: "2027-01-01",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/java-8-to-17-checklist/",
    title: "Java 8 to Java 17 Upgrade Checklist for Architects",
    description:
      "Practical Java 8 to 17 migration checklist covering modules, removed APIs, GC defaults, Spring/Jakarta updates, Maven/Gradle and container tuning.",
    absoluteTitle: true,
    lastModified: "2027-01-01",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/dotnet-framework-to-dotnet-checklist/",
    title: ".NET Framework to Modern .NET Upgrade Checklist",
    description:
      "Step-by-step checklist for moving .NET Framework apps to modern .NET: SDK-style projects, NuGet triage, ASP.NET Core shifts and Linux hosting.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/modernising-etl-data-pipelines/",
    title: "ETL modernization: migrate batch pipelines safely",
    description:
      "How to map lineage across Airflow, dbt, Spark, SQL and Kafka, validate idempotency, triage secrets and move batch jobs in controlled waves.",
    absoluteTitle: true,
    lastModified: "2027-01-01",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/dependency-and-vulnerability-triage/",
    title: "Dependency and Vulnerability Triage Before Migration",
    description:
      "How to separate exploitable risk from upgrade noise across lockfiles, OSV advisories, transitive packages and end-of-life runtimes.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/writing-a-migration-plan/",
    title: "Writing a Migration Plan Your Team Will Follow",
    description:
      "How to write a practical cloud migration plan with dependency waves, clear 7R-style strategies, rollback checks, sizing rules and approvals.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/angularjs-to-angular-or-react/",
    title: "Migrating AngularJS to Angular or React",
    description: "Choose an AngularJS replacement by porting a single route. Test binding, routing, form state and cleanup before moving the rest of the UI.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/java-8-to-21/",
    title: "Java 8 to Java 21 migration checklist",
    description: "Separate JDK, build and framework changes. Check encoding, removed APIs, reflective access and operational behaviour on the way to Java 21.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/jquery-to-modern-javascript/",
    title: "From jQuery to modern JavaScript",
    description: "Replace selectors, delegated events and AJAX calls in small batches while preserving keyboard behaviour, form encoding and error messages.",
    absoluteTitle: true,
    lastModified: "2026-12-20",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/on-premises-to-cloud/",
    title: "Cloud migration assessment for AWS, Azure and Google Cloud",
    description: "Review an on-premises architecture, compare AWS, Azure and Google Cloud costs, check access boundaries and rehearse rollback before moving a workload.",
    absoluteTitle: true,
    lastModified: "2027-01-01",
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    path: "/guides/cobol-modernisation/",
    title: "COBOL modernisation for batch systems",
    description: "Map copybooks, job steps and file contracts before choosing whether to retain, wrap or replace COBOL. Reconcile results and rehearse restarts.",
    absoluteTitle: true,
    lastModified: "2027-01-01",
    changeFrequency: "monthly",
    priority: 0.8,
  },
] as const satisfies readonly PublicPageConfig[];

export type PublicPagePath = (typeof publicPageEntries)[number]["path"];

const entryByPath = new Map<PublicPagePath, PublicPageConfig>(
  publicPageEntries.map((entry) => [entry.path, entry]),
);

export const pages: Record<PublicPagePath, string> = Object.fromEntries(
  publicPageEntries.map((entry) => [entry.path, entry.title]),
) as Record<PublicPagePath, string>;

export function publicPageConfig(path: PublicPagePath): PublicPageConfig {
  const entry = entryByPath.get(path);
  if (!entry) throw new Error(`Unknown public page path: ${path}`);
  return entry;
}

export function cardFile(path: PublicPagePath) {
  return (path === "/" ? "home" : path.slice(1, -1).replaceAll("/", "-")) + ".png";
}

export function publicMetadata(path: PublicPagePath): Metadata {
  const entry = publicPageConfig(path);
  const url = origin + path;
  const card = origin + "/share-cards/" + cardFile(path);
  return {
    title: entry.absoluteTitle ? { absolute: entry.title } : entry.title,
    description: entry.description,
    alternates: { canonical: url, ...(
      path === "/guides/java-8-auf-17-migrieren/" || path === "/guides/java-8-to-17-checklist/"
        ? { languages: { de: origin + "/guides/java-8-auf-17-migrieren/", en: origin + "/guides/java-8-to-17-checklist/" } }
        : {}
    ) },
    openGraph: {
      locale: path === "/guides/java-8-auf-17-migrieren/" ? "de_DE" : "en_GB",
      type: path.startsWith("/guides/") && path !== "/guides/" ? "article" : "website",
      title: entry.title,
      description: entry.description,
      url,
      siteName: BRAND_NAME,
      images: [{ url: card, width: 1200, height: 630, alt: entry.title }],
    },
    twitter: {
      card: "summary_large_image",
      images: [{ url: card, alt: entry.title }],
      title: entry.title,
      description: entry.description,
    },
    robots: { index: true, follow: true },
  };
}

export type BreadcrumbItem = { name: string; path: PublicPagePath };

export function breadcrumbJsonLd(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: origin + item.path,
    })),
  };
}

export function articleJsonLd(params: {
  path: PublicPagePath;
  headline: string;
  description: string;
  datePublished: string;
  dateModified?: string;
  keywords?: string[];
}) {
  const url = origin + params.path;
  return {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: params.headline,
    description: params.description,
    url,
    mainEntityOfPage: url,
    image: origin + "/share-cards/" + cardFile(params.path),
    datePublished: params.datePublished,
    dateModified: params.dateModified ?? params.datePublished,
    publisher: {
      "@type": "Organization",
      name: BRAND_NAME,
      url: origin + "/",
    },
    ...(params.keywords?.length ? { keywords: params.keywords.join(", ") } : {}),
  };
}

export function faqJsonLd(items: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

/** The site-wide organization, website and product, for the home page. */
export function siteJsonLd() {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: BRAND_NAME,
      url: origin + "/",
      logo: origin + "/light-512.png",
      email: CONTACT_EMAIL,
      sameAs: [LINKEDIN_URL],
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: BRAND_NAME,
      url: origin + "/",
    },
    productJsonLd(),
  ];
}

/** The product as a web application. It is free during launch; members bring their own AI key. */
export function productJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: BRAND_NAME,
    url: origin + "/",
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web browser",
    description:
      "Review legacy code, map your architecture and compare AWS, Azure or Google Cloud options before migrating.",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR", description: "Free during launch with your own AI key" },
  };
}

export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
