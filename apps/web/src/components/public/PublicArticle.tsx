import { ArrowRight } from "lucide-react";
import { BookOpen, FileSearch, HelpCircle, Layers, ShieldCheck, Tag } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/public/Breadcrumbs";
import { JsonLd } from "@/components/public/JsonLd";
import { PublicShell } from "@/components/public/PublicShell";
import { type BreadcrumbItem, breadcrumbJsonLd } from "@/lib/publicPages";
import { ProductJourneyArt } from "@/components/public/ProductJourneyArt";
import { GUIDES } from "@/lib/guides";

export function StartFreeButton({ className = "", onColour = false }: { className?: string; onColour?: boolean }) {
  const colours = onColour ? "bg-white text-blue-700 hover:bg-blue-50" : "bg-brand-600 text-white hover:bg-brand-700";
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
    <section className="public-cta flex flex-wrap items-center justify-between gap-4 rounded-xl p-5 sm:p-7">
      <div className="max-w-xl">
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-1 text-slate-600 dark:text-slate-400">{body}</p>
      </div>
      <StartFreeButton onColour />
    </section>
  );
}

export function PublicPageFrame({
  breadcrumbs,
  extraJsonLd,
  children,
  maxWidth = "max-w-7xl",
}: {
  breadcrumbs: BreadcrumbItem[];
  extraJsonLd?: unknown[];
  children: ReactNode;
  maxWidth?: string;
}) {
  return (
    <PublicShell currentPath={breadcrumbs.at(-1)?.path}>
      <JsonLd data={breadcrumbJsonLd(breadcrumbs)} />
      {extraJsonLd?.map((data, index) => (
        <JsonLd key={index} data={data} />
      ))}
      <div className={`mx-auto w-full ${maxWidth} px-3 py-6 sm:px-6 lg:px-8`}>
        <Breadcrumbs items={breadcrumbs} />
        {breadcrumbs.some((item) => item.path.startsWith("/product/") && item.path !== "/product/") && <ProductJourneyArt title={breadcrumbs.at(-1)?.name ?? "Product workflow"} />}
        <div className="public-layout mt-3">
          <aside className="public-rail hidden xl:block" aria-label="Explore AI Software Modernizer">
            <div className="sticky top-[4.5rem] space-y-3"><nav className="panel space-y-0.5 p-2">
              {[
                ["/product/", "Product", Layers, "from-violet-500 to-indigo-500"], ["/guides/", "Guides", BookOpen, "from-emerald-500 to-teal-400"], ["/security/", "Security", ShieldCheck, "from-rose-500 to-orange-400"], ["/faq/", "FAQ", HelpCircle, "from-amber-500 to-orange-400"], ["/pricing/", "Pricing", Tag, "from-pink-500 to-fuchsia-500"],
              ].map(([href, label, Icon, tile]) => {
                const ItemIcon = Icon as typeof Layers;
                return <Link key={href as string} href={href as string} className="flex items-center gap-3 rounded-lg p-2 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"><span className={`color-tile grid size-9 place-items-center rounded-full bg-gradient-to-br ${tile as string} text-white`}><ItemIcon size={18}/></span>{label as string}</Link>;
              })}
            </nav>
            <section className="public-rail-promo rounded-xl p-4 text-white"><FileSearch size={22}/><h2 className="mt-2 font-bold">Start with evidence</h2><p className="mt-1 text-sm text-white">Review a repository without running its code.</p><StartFreeButton className="mt-3" onColour /></section>
            <section className="panel p-4"><h2 className="font-bold">Featured guides</h2><ul className="mt-2 space-y-2 text-sm">{GUIDES.slice(0, 4).map((guide) => <li key={guide.slug}><Link className="text-link hover:underline" href={guide.path}>{guide.title}</Link></li>)}</ul></section></div>
          </aside>
          <div className="public-content space-y-5">{children}</div>
          <aside className="public-rail hidden 2xl:block" aria-label="Helpful links">
            <section className="panel sticky top-20 p-4"><h2 className="font-bold">Plan your next step</h2><p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Explore practical migration guidance and product security details.</p><Link className="mt-3 block rounded-lg bg-violet-50 p-3 font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-200" href="/guides/">Browse guides →</Link><Link className="mt-2 block rounded-lg bg-emerald-50 p-3 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" href="/security/">Security controls →</Link></section>
          </aside>
        </div>
      </div>
    </PublicShell>
  );
}
