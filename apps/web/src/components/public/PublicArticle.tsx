import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/public/Breadcrumbs";
import { JsonLd } from "@/components/public/JsonLd";
import { PublicShell } from "@/components/public/PublicShell";
import { type BreadcrumbItem, breadcrumbJsonLd } from "@/lib/publicPages";
import { GUIDES } from "@/lib/guides";
import { OnThisPage } from "@/components/public/OnThisPage";

const PRODUCT_PAGES = [
  ["/product/", "Overview"],
  ["/product/repository-intelligence/", "Repository intelligence"],
  ["/product/code-review/", "Code review"],
  ["/product/migration-plans/", "Migration plans"],
  ["/product/data-pipelines/", "Data pipelines"],
  ["/product/integrations/", "Integrations"],
  ["/product/bring-your-own-ai-key/", "Bring your own AI key"],
] as const;

export function StartFreeButton({ className = "", onColour = false }: { className?: string; onColour?: boolean }) {
  const colours = onColour ? "bg-white text-link hover:bg-app" : "bg-brand-600 text-white hover:bg-brand-700";
  return (
    <Link
      href="/login/"
      className={`action ${colours} max-sm:w-full ${className}`.trim()}
    >
      Start free <ArrowRight size={18} aria-hidden />
    </Link>
  );
}

export function PublicCta({
  title = "Ready to review your codebase?",
  body = "Free during launch — bring your own AI key, or start with the 3-review trial. Static checks continue to work without a provider key.",
}: {
  title?: string;
  body?: string;
}) {
  return (
    <section className="panel flex flex-wrap items-center justify-between gap-4 p-5">
      <div className="max-w-xl">
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-1 text-fg-muted">{body}</p>
      </div>
      <StartFreeButton />
    </section>
  );
}

export function PublicPageFrame({
  breadcrumbs,
  extraJsonLd,
  children,
  maxWidth = "max-w-7xl",
  rail = true,
}: {
  rail?: boolean;
  breadcrumbs: BreadcrumbItem[];
  extraJsonLd?: unknown[];
  children: ReactNode;
  maxWidth?: string;
}) {
  const current = breadcrumbs.at(-1)?.path;
  return (
    <PublicShell currentPath={current}>
      <JsonLd data={breadcrumbJsonLd(breadcrumbs)} />
      {extraJsonLd?.map((data, index) => (
        <JsonLd key={index} data={data} />
      ))}
      <div className={`mx-auto w-full ${maxWidth} px-3 py-6 sm:px-6 lg:px-8`}>
        <Breadcrumbs items={breadcrumbs} />
        <div className={`${rail ? "public-layout" : ""} mt-3`}>
          {rail && <aside className="public-rail hidden xl:block" aria-label="Article navigation">
            <div className="sticky top-[4.5rem] max-h-[calc(100dvh-5rem)] space-y-3 overflow-y-auto pb-2">
              {current?.startsWith("/product/") && <nav aria-label="Product pages" className="panel p-3">
                <h2 className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-fg-muted">Product</h2>
                <ul className="space-y-0.5 text-sm">{PRODUCT_PAGES.map(([href, label]) => <li key={href}><Link href={href} aria-current={current === href ? "page" : undefined} className={`block rounded-md px-2 py-1.5 hover:bg-hover ${current === href ? "bg-tint font-semibold text-link" : "text-fg"}`}>{label}</Link></li>)}</ul>
              </nav>}
              <OnThisPage />
              {current?.startsWith("/guides/") ? <nav aria-label="All guides" className="panel p-3">
                <h2 className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-fg-muted">Guides</h2>
                <ul className="space-y-0.5 text-sm">{[["/guides/", "All guides"] as const, ...GUIDES.map((g) => [g.path, g.title] as const)].map(([href, label]) => <li key={href}><Link href={href} aria-current={current === href ? "page" : undefined} className={`block rounded-md px-2 py-1.5 hover:bg-hover ${current === href ? "bg-tint font-semibold text-link" : "text-fg"}`}>{label}</Link></li>)}</ul>
              </nav> : <section className="panel p-4"><h2 className="font-bold">Featured guides</h2><ul className="mt-2 space-y-2 text-sm">{GUIDES.slice(0, 4).map((guide) => <li key={guide.slug}><Link className="text-link hover:underline" href={guide.path}>{guide.title}</Link></li>)}</ul></section>}
            </div>
          </aside>}
          <div className="public-content space-y-5">{children}</div>
        </div>
      </div>
    </PublicShell>
  );
}
