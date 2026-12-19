import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/public/Breadcrumbs";
import { JsonLd } from "@/components/public/JsonLd";
import { PublicShell } from "@/components/public/PublicShell";
import { type BreadcrumbItem, breadcrumbJsonLd } from "@/lib/publicPages";

export function StartFreeButton({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/login/"
      className={`action bg-brand-600 text-white hover:bg-brand-700 max-sm:w-full ${className}`.trim()}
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
        <p className="mt-1 text-slate-600 dark:text-slate-400">{body}</p>
      </div>
      <StartFreeButton />
    </section>
  );
}

export function PublicPageFrame({
  breadcrumbs,
  extraJsonLd,
  children,
  maxWidth = "max-w-5xl",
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
        <div className="space-y-5">{children}</div>
      </div>
    </PublicShell>
  );
}
