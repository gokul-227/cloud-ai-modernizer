import Link from "next/link";
import { ScoreRing, SeverityBadges } from "./Score";
import { statusTone } from "./ProductReview";
import { Badge, fmtDate, sentence } from "@/components/ui";
import type { Review } from "@/lib/api";

const CLOUD: Record<string, string> = { aws: "AWS", azure: "Azure", gcp: "Google Cloud", undecided: "Cloud not decided" };
export const cloudLabel = (key: string | null) => CLOUD[key ?? "undecided"] ?? sentence(key!);
const STAGE: Record<string, string> = { idea: "Idea", early: "Early build", growth: "Live and growing", mature: "Mature", unknown: "Stage not set" };
export const stageLabel = (key: string) => STAGE[key] ?? sentence(key);

export const reviewState = (r: Review) => sentence(["queued", "running"].includes(r.status) && r.stage ? r.stage : r.status);

/** Finding counts when a review is done, otherwise where it has got to. */
export const ReviewResult = ({ review }: { review: Review }) => review.status === "completed"
  ? <SeverityBadges counts={review.finding_counts} empty="No findings" />
  : <Badge tone={statusTone(review.status)}>{reviewState(review)}</Badge>;

export function ReviewRow({ review: r, name }: { review: Review; name: string }) {
  return (
    <li>
      <Link href={`/app/reviews/detail/?id=${r.id}`} className="flex items-center gap-3 rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-slate-800">
        <ScoreRing score={r.overall_score} />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{name}</span>
          <span className="block text-xs text-slate-500">{fmtDate(r.created_at)} · {stageLabel(r.product_stage)} · {cloudLabel(r.target_cloud)}</span>
          <span className="mt-1 block sm:hidden"><ReviewResult review={r} /></span>
        </span>
        <span className="hidden shrink-0 sm:block"><ReviewResult review={r} /></span>
      </Link>
    </li>
  );
}
