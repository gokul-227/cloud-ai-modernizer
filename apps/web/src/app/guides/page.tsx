import { HeadArt } from "@/components/public/HeadArt";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { GuideCard } from "@/components/public/GuideCard";
import { PublicCta, PublicPageFrame, StartFreeButton } from "@/components/public/PublicArticle";
import { GUIDES } from "@/lib/guides";
import { publicMetadata } from "@/lib/publicPages";

export const metadata = publicMetadata("/guides/");

export default function GuidesHubPage() {
  return (
    <PublicPageFrame
      breadcrumbs={[
        { name: "Home", path: "/" },
        { name: "Guides", path: "/guides/" },
      ]}
    >
      <header className="panel head-surface relative overflow-hidden p-6 sm:p-8 md:pr-72">
        <HeadArt scene="guide" />
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-link">
          <BookOpen size={16} aria-hidden />
          Engineering guides
        </div>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
          Practical guides for legacy and cloud modernisation
        </h1>
        <p className="mt-3 max-w-3xl text-fg-muted">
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
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {GUIDES.map((guide) => <GuideCard key={guide.slug} guide={guide} />)}
        </div>
      </section>

      <PublicCta />
    </PublicPageFrame>
  );
}
