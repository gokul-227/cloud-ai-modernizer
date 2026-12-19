import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { GUIDES } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";
import { GuideCover } from "@/components/public/GuideCover";

export const metadata = publicMetadata("/guides/");

export default function GuidesHubPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Guides", path: "/guides/" },
      ]}
    >
      <header className="panel p-6 sm:p-8">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-link">
          <BookOpen size={16} aria-hidden />
          Engineering guides
        </div>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Practical guides for legacy and cloud modernisation
        </h1>
        <p className="mt-3 max-w-3xl text-slate-600 dark:text-slate-400">
          Written for architects and engineering leaders planning real migrations: checklists,
          sequencing trade-offs, security triage and data-pipeline lineage without hype.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <StartFreeButton />
          <Link
            href="/product/"
            className="action bg-slate-100 hover:brightness-95 max-sm:w-full dark:bg-slate-800"
          >
            Explore the product
          </Link>
        </div>
      </header>

      <section aria-labelledby="all-guides" className="space-y-3">
        <h2 id="all-guides" className="text-xl font-bold">All technical guides ({GUIDES.length})</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {GUIDES.map((guide) => (
            <article key={guide.slug} className="panel flex flex-col gap-3 overflow-hidden p-3 transition hover:-translate-y-0.5">
              <GuideCover title={guide.category} variant={GUIDES.indexOf(guide)} />
              <div className="p-2">
              <div className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-link">
                <span>{guide.category}</span>
                <span aria-hidden className="text-slate-400">·</span>
                <span className="text-slate-600 dark:text-slate-400">{guide.readingMinutes} min read</span>
                <span aria-hidden className="text-slate-400">·</span>
                <time dateTime={guide.datePublished} className="text-slate-600 dark:text-slate-400">
                  {guide.datePublished}
                </time>
              </div>
              <h3 className="mt-2 text-[17px] font-semibold">
                <Link href={guide.path} className="hover:text-link hover:underline">
                  {guide.headline}
                </Link>
              </h3>
              <p className="mt-2 text-slate-600 dark:text-slate-400">{guide.summary}</p>
              <div className="mt-auto pt-4">
                <Link
                  href={guide.path}
                  className="inline-flex items-center gap-1 font-semibold text-link hover:underline"
                >
                  Read guide <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
