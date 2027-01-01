import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { Art } from "@/components/Art";
import { CategoryChip } from "@/components/public/CategoryChip";
import type { Guide } from "@/lib/guides/types";
import { TONE_CHIP, categoryLook } from "@/lib/palette";

// The route each guide covers, shown on its picture so cards of one category still differ.
const ROUTE: Record<string, string> = {
  "angularjs-to-angular-or-react": "AngularJS → Angular / React", "java-8-to-21": "Java 8 → 21", "jquery-to-modern-javascript": "jQuery → modern JS",
  "on-premises-to-cloud": "On-premises → cloud", "cobol-modernisation": "COBOL batch", "dotnet-framework-to-dotnet-checklist": ".NET Framework → .NET",
  "modernising-etl-data-pipelines": "ETL pipelines", "dependency-and-vulnerability-triage": "Dependencies & CVEs", "writing-a-migration-plan": "Migration plan",
  "assessing-a-legacy-codebase": "Legacy assessment", "strangler-fig-migration": "Strangler fig", "python-2-to-3-checklist": "Python 2 → 3",
  "java-8-to-17-checklist": "Java 8 → 17", "java-8-auf-17-migrieren": "Java 8 → 17",
};

/** Guide card with its category colour and picture. The whole card is one link target via the title. */
export function GuideCard({ guide, compact = false }: { guide: Guide; compact?: boolean }) {
  const [tone, scene] = categoryLook(guide.category);
  return (
    <article className="panel lift relative flex flex-col overflow-hidden">
      <div className={`relative flex items-center justify-center ${TONE_CHIP[tone]} ${compact ? "h-28" : "h-36"}`}>
        <Art scene={scene} size={compact ? 168 : 216} />
        {ROUTE[guide.slug] && <span className="absolute bottom-2 left-2 rounded-md bg-surface px-2 py-0.5 font-mono text-xs font-semibold text-fg shadow-card">{ROUTE[guide.slug]}</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          <CategoryChip category={guide.category} />
          <span className="inline-flex items-center gap-1"><Clock size={14} aria-hidden />{guide.readingMinutes} min read</span>
          {!compact && <time dateTime={guide.datePublished}>{guide.datePublished}</time>}
        </div>
        <h3 className="mt-2 text-[17px] font-bold">
          <Link href={guide.path} className="after:absolute after:inset-0 hover:text-link hover:underline">{guide.headline}</Link>
        </h3>
        <p className="mt-1 text-sm text-fg-muted">{guide.summary}</p>
        {!compact && <span aria-hidden className="mt-auto inline-flex items-center gap-1 pt-3 font-semibold text-link">Read guide <ArrowRight size={16} /></span>}
      </div>
    </article>
  );
}
