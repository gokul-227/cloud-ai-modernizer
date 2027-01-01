import { cleanup, render, screen } from "@testing-library/react";
import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { ALL_FAQ_ITEMS } from "@/lib/faq";
import { longFormGuides as GUIDES, countGuideWords, getGuide } from "@/lib/guides";
import { cardFile, publicMetadata, BRAND_NAME, CONTACT_EMAIL, origin, publicPageEntries, type PublicPagePath } from "@/lib/publicPages";

afterEach(cleanup);

type RouteModule = {
  default: () => React.ReactElement;
  metadata: Metadata;
};

const NEW_ROUTES: { path: PublicPagePath; load: () => Promise<RouteModule>; isGuide?: boolean; isFaq?: boolean }[] = [
  { path: "/guides/angularjs-to-angular-or-react/", load: () => import("@/app/guides/angularjs-to-angular-or-react/page"), isGuide: true },
  { path: "/guides/java-8-to-21/", load: () => import("@/app/guides/java-8-to-21/page"), isGuide: true },
  { path: "/guides/jquery-to-modern-javascript/", load: () => import("@/app/guides/jquery-to-modern-javascript/page"), isGuide: true },
  { path: "/guides/on-premises-to-cloud/", load: () => import("@/app/guides/on-premises-to-cloud/page"), isGuide: true },
  { path: "/guides/cobol-modernisation/", load: () => import("@/app/guides/cobol-modernisation/page"), isGuide: true },
  { path: "/quick-scan/", load: () => import("@/app/quick-scan/page") },
  { path: "/product/", load: () => import("@/app/product/page") },
  { path: "/product/code-review/", load: () => import("@/app/product/code-review/page") },
  { path: "/product/migration-plans/", load: () => import("@/app/product/migration-plans/page") },
  { path: "/product/repository-intelligence/", load: () => import("@/app/product/repository-intelligence/page") },
  { path: "/product/data-pipelines/", load: () => import("@/app/product/data-pipelines/page") },
  { path: "/product/integrations/", load: () => import("@/app/product/integrations/page") },
  { path: "/product/bring-your-own-ai-key/", load: () => import("@/app/product/bring-your-own-ai-key/page") },
  { path: "/security/", load: () => import("@/app/security/page") },
  { path: "/faq/", load: () => import("@/app/faq/page"), isFaq: true },
  { path: "/guides/", load: () => import("@/app/guides/page") },
  { path: "/guides/assessing-a-legacy-codebase/", load: () => import("@/app/guides/assessing-a-legacy-codebase/page"), isGuide: true },
  { path: "/guides/strangler-fig-migration/", load: () => import("@/app/guides/strangler-fig-migration/page"), isGuide: true },
  { path: "/guides/python-2-to-3-checklist/", load: () => import("@/app/guides/python-2-to-3-checklist/page"), isGuide: true },
  { path: "/guides/java-8-to-17-checklist/", load: () => import("@/app/guides/java-8-to-17-checklist/page"), isGuide: true },
  { path: "/guides/dotnet-framework-to-dotnet-checklist/", load: () => import("@/app/guides/dotnet-framework-to-dotnet-checklist/page"), isGuide: true },
  { path: "/guides/modernising-etl-data-pipelines/", load: () => import("@/app/guides/modernising-etl-data-pipelines/page"), isGuide: true },
  { path: "/guides/dependency-and-vulnerability-triage/", load: () => import("@/app/guides/dependency-and-vulnerability-triage/page"), isGuide: true },
  { path: "/guides/writing-a-migration-plan/", load: () => import("@/app/guides/writing-a-migration-plan/page"), isGuide: true },
];

function resolvedTitle(title: Metadata["title"]): string {
  if (!title) return "";
  if (typeof title === "string") return `${title} · ${BRAND_NAME}`;
  if ("absolute" in title && title.absolute) return title.absolute;
  return "";
}

function readJsonLd(container: HTMLElement): Record<string, unknown>[] {
  return Array.from(container.querySelectorAll('script[type="application/ld+json"]')).map((el) =>
    JSON.parse(el.textContent ?? "{}") as Record<string, unknown>,
  );
}

describe("public SEO sitemap and robots", () => {
  it("lists every public page with trailing slashes and lastModified", () => {
    const entries = sitemap();
    const sitemapPaths = entries.map((entry) => new URL(entry.url).pathname);
    const registeredPaths = publicPageEntries.map((entry) => entry.path).filter(path => path !== "/login/");
    expect(sitemapPaths).not.toContain("/login/");
    expect(sitemapPaths).toEqual(registeredPaths);
    expect(new Set(sitemapPaths).size).toBe(registeredPaths.length);
    for (const entry of entries) {
      expect(entry.url.startsWith(origin)).toBe(true);
      expect(entry.url.endsWith("/")).toBe(true);
      const pathname = new URL(entry.url).pathname;
      const updated = pathname.startsWith("/guides/") || ["/", "/login/", "/privacy/", "/quick-scan/"].includes(pathname);
      if (["/", "/contact/", "/privacy/", "/security/", "/quick-scan/", "/guides/cobol-modernisation/", "/guides/java-8-to-17-checklist/", "/guides/java-8-auf-17-migrieren/", "/guides/modernising-etl-data-pipelines/", "/guides/on-premises-to-cloud/"].includes(pathname)) expect(entry.lastModified).toBe("2027-01-01");
      else if (pathname === "/impressum/") expect(entry.lastModified).toBe("2026-12-24");
      else expect(entry.lastModified).toBe(updated ? "2026-12-20" : "2026-12-19");
    }
  });

  it("points every public page at a distinct static PNG for both card formats", () => {
    const images = publicPageEntries.map(({ path, title }) => {
      const metadata = publicMetadata(path);
      const url = origin + "/share-cards/" + cardFile(path);
      expect(metadata.openGraph?.images).toEqual([{ url, width: 1200, height: 630, alt: title }]);
      expect(metadata.twitter?.images).toEqual([{ url, alt: title }]);
      expect(metadata.openGraph?.locale).toBe(path === "/guides/java-8-auf-17-migrieren/" ? "de_DE" : "en_GB");
      return url;
    });
    expect(new Set(images).size).toBe(images.length);
  });

  it("keeps robots.txt pointing to the sitemap", () => {
    const config = robots();
    expect(config.sitemap).toBe(`${origin}/sitemap.xml`);
  });

  it("has unique titles (<=60 chars) and meta descriptions (<=155 chars) for all public pages", () => {
    const seenTitles = new Set<string>();
    for (const entry of publicPageEntries) {
      const isAbsolute = "absoluteTitle" in entry && Boolean(entry.absoluteTitle);
      const fullTitle = isAbsolute ? entry.title : `${entry.title} · ${BRAND_NAME}`;
      expect(fullTitle.length, `Title too long for ${entry.path}: "${fullTitle}"`).toBeLessThanOrEqual(60);
      expect(seenTitles.has(fullTitle), `Duplicate title: "${fullTitle}"`).toBe(false);
      seenTitles.add(fullTitle);
      expect(entry.description.length, `Description too long for ${entry.path}`).toBeLessThanOrEqual(155);
      expect(entry.description.length, `Description too short for ${entry.path}`).toBeGreaterThanOrEqual(50);
    }
  });
});

describe("public pages metadata, JSON-LD, headings and links", () => {
  it.each(NEW_ROUTES)("renders $path cleanly with valid metadata, JSON-LD and Start free CTA", async ({ path: routePath, load, isGuide, isFaq }) => {
    const mod = await load();
    expect(mod.metadata.alternates?.canonical).toBe(`${origin}${routePath}`);
    expect(resolvedTitle(mod.metadata.title).length).toBeLessThanOrEqual(60);
    expect(mod.metadata.description?.length ?? 0).toBeLessThanOrEqual(155);
    expect(mod.metadata.openGraph?.url).toBe(`${origin}${routePath}`);
    expect(mod.metadata.openGraph?.title).toBeTruthy();
    expect(mod.metadata.openGraph?.description).toBeTruthy();
    expect(typeof mod.metadata.robots === "object" && mod.metadata.robots?.index).toBe(true);

    const Page = mod.default;
    const { container } = render(<Page />);

    // Exactly one h1 and no skipped heading levels
    const headings = Array.from(container.querySelectorAll("h1, h2, h3, h4, h5, h6"));
    expect(headings.filter((h) => h.tagName === "H1").length).toBe(1);
    let prevLevel = 0;
    for (const heading of headings) {
      const level = Number(heading.tagName.slice(1));
      if (prevLevel > 0) {
        expect(level - prevLevel, `Heading jump in ${routePath}: h${prevLevel} -> h${level}`).toBeLessThanOrEqual(1);
      }
      prevLevel = level;
    }

    // In-page Start free CTA pointing to /login (Next Link strips trailing slash in jsdom hrefs)
    const startLinks = screen.getAllByRole("link", { name: /Start free/i });
    expect(startLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of startLinks) {
      expect(["/login", "/login/"]).toContain(link.getAttribute("href"));
    }

    // JSON-LD shape
    const schemas = readJsonLd(container);
    const breadcrumb = schemas.find((item) => item["@type"] === "BreadcrumbList");
    expect(breadcrumb).toBeTruthy();
    expect(Array.isArray(breadcrumb?.itemListElement)).toBe(true);
    const crumbs = breadcrumb?.itemListElement as { position: number; name: string; item: string }[];
    expect(crumbs.length).toBeGreaterThanOrEqual(2);
    expect(crumbs.at(-1)?.item).toBe(`${origin}${routePath}`);

    if (isGuide) {
      const article = schemas.find((item) => item["@type"] === "TechArticle" || item["@type"] === "Article");
      expect(article).toBeTruthy();
      const guide = getGuide(routePath.split("/")[2]);
      expect(article?.datePublished).toBe(GUIDES.includes(guide) ? "2026-12-19" : "2026-12-20");
      expect(guide.sections.some(section => section.checklist?.length)).toBe(true);
      expect(guide.faq.length).toBeGreaterThan(0);
      const faq = schemas.find(item => item["@type"] === "FAQPage");
      expect(faq?.mainEntity).toHaveLength(guide.faq.length);
      for (const { question, answer } of guide.faq) {
        expect(container.textContent).toContain(question);
        expect(container.textContent).toContain(answer);
        expect(JSON.stringify(faq)).toContain(answer);
      }
      expect((article?.publisher as { name?: string })?.name).toBe(BRAND_NAME);
      expect(article?.author).toBeUndefined();
    }

    if (isFaq) {
      const faqSchema = schemas.find((item) => item["@type"] === "FAQPage");
      expect(faqSchema).toBeTruthy();
      const entities = faqSchema?.mainEntity as { name: string; acceptedAnswer: { text: string } }[];
      expect(entities.length).toBe(ALL_FAQ_ITEMS.length);
      for (const item of ALL_FAQ_ITEMS) {
        expect(container.textContent).toContain(item.question);
        expect(container.textContent).toContain(item.answer);
      }
    }
  });

  it("ensures every new page is reachable from the PublicShell footer", async () => {
    const { default: ProductPage } = await import("@/app/product/page");
    const { container } = render(<ProductPage />);
    const footerLinks = new Set(
      Array.from(container.querySelectorAll("footer a"))
        .map((a) => a.getAttribute("href") ?? "")
        .map((href) => (href.startsWith("/") && !href.endsWith("/") ? `${href}/` : href)),
    );
    for (const route of NEW_ROUTES) {
      expect(footerLinks.has(route.path), `Missing footer link for ${route.path}`).toBe(true);
    }
  });
});

describe("guides depth and forbidden claims scan", () => {
  it("contains 6-10 long-form guides each with 800-1500 words", () => {
    expect(GUIDES.length).toBeGreaterThanOrEqual(6);
    expect(GUIDES.length).toBeLessThanOrEqual(10);
    for (const guide of GUIDES) {
      const words = countGuideWords(guide);
      expect(words, `Guide ${guide.slug} word count ${words}`).toBeGreaterThanOrEqual(800);
      expect(words, `Guide ${guide.slug} word count ${words}`).toBeLessThanOrEqual(1500);
      expect(guide.datePublished).toBe("2026-12-19");
    }
  });

  it("contains no forbidden compliance or marketing claims across all new content", () => {
    const forbidden = /\b(SOC\s*2|ISO\s*27001|GDPR-certified|certified|trusted by|customers love|enterprise-ready)\b/i;
    const emailPattern = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

    const filesToScan = [
      "src/lib/publicPages.ts",
      "src/lib/productPages.ts",
      "src/lib/faq.ts",
      "src/lib/guides/migrations.ts",
      "src/lib/guides/part1.ts",
      "src/lib/guides/part2.ts",
      "src/components/public/PublicShell.tsx",
      "src/components/public/PublicArticle.tsx",
      "src/components/public/GuideView.tsx",
      "src/app/product/page.tsx",
      "src/app/product/code-review/page.tsx",
      "src/app/product/migration-plans/page.tsx",
      "src/app/product/repository-intelligence/page.tsx",
      "src/app/product/data-pipelines/page.tsx",
      "src/app/product/integrations/page.tsx",
      "src/app/product/bring-your-own-ai-key/page.tsx",
      "src/app/security/page.tsx",
      "src/app/faq/page.tsx",
      "src/app/guides/page.tsx",
    ];

    const root = path.resolve(process.cwd());
    for (const rel of filesToScan) {
      const text = readFileSync(path.join(root, rel), "utf8");
      const match = text.match(forbidden);
      expect(match, `Forbidden claim "${match?.[0]}" found in ${rel}`).toBeNull();
      const emails = text.match(emailPattern) ?? [];
      for (const email of emails) {
        expect(email.toLowerCase(), `Unexpected email "${email}" in ${rel}`).toBe(CONTACT_EMAIL);
      }
    }
  });
});

describe("home and pricing structured data", () => {
  it("describes the organization, website and free product on the home page", async () => {
    const { default: Home, metadata } = (await import("@/app/page")) as RouteModule;
    expect(resolvedTitle(metadata.title).length).toBeLessThanOrEqual(60);
    const { container } = render(<Home />);
    const types = readJsonLd(container).map((item) => item["@type"]);
    expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite", "SoftwareApplication"]));
    const app = readJsonLd(container).find((item) => item["@type"] === "SoftwareApplication");
    expect((app?.offers as { price: string }).price).toBe("0");
  });

  it("gives the pricing page the product offer and a breadcrumb", async () => {
    const { default: Pricing } = (await import("@/app/pricing/page")) as RouteModule;
    const { container } = render(<Pricing />);
    const types = readJsonLd(container).map((item) => item["@type"]);
    expect(types).toEqual(expect.arrayContaining(["SoftwareApplication", "BreadcrumbList"]));
  });
});

it("explains AI routing and the scope of COBOL analysis", async () => {
  const { default: Security } = await import("@/app/security/page");
  render(<Security />);
  const flows = document.querySelector("#data-flows")?.textContent;
  for (const name of ["Groq", "Ollama", "OpenRouter", "custom", "Quick scan"])
    expect(flows).toContain(name);
  // Owner decision 2027-01-01: public pages describe suppliers by kind, never by name.
  expect(document.body.textContent).not.toMatch(/Cloudflare|WorkOS|PostHog/);
  expect(getGuide("cobol-modernisation").howProductHelps.intro).toContain("does not parse copybooks");
});

it("links both Java translations and identifies the German article", async () => {
  const de = await import("@/app/guides/java-8-auf-17-migrieren/page");
  const en = await import("@/app/guides/java-8-to-17-checklist/page");
  for (const mod of [de, en]) expect(mod.metadata.alternates?.languages).toEqual({
    de: origin + "/guides/java-8-auf-17-migrieren/", en: origin + "/guides/java-8-to-17-checklist/",
  });
  render(<de.default />);
  expect(screen.getByRole("heading", { name: "Java 8 auf 17 migrieren" }).closest("article")?.lang).toBe("de");
  expect(getGuide("modernising-etl-data-pipelines").headline).toContain("ETL modernization");
});

it("links the contact page from the footer and offers a mail link", async () => {
  const { default: Contact } = await import("@/app/contact/page");
  const { container } = render(<Contact />);
  expect(container.querySelector('footer a[href^="/contact"]')).toBeTruthy();
  expect(container.querySelector("article a")?.getAttribute("href")).toBe("mailto:" + CONTACT_EMAIL);
});
