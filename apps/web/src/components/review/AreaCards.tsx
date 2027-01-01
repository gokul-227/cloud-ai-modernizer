import Link from "next/link";
import { Plus } from "lucide-react";
import { AREA_LABEL, type Area, type Review } from "@/lib/api";
import { ScoreRing } from "./Score";
import { AREA_ICON, AREA_TONE, countWord } from "./areaArt";

/** Checked areas as large score cards; every unchecked area together in one card with one way to add code. */
export function AreaCards({ areas, scores, picked, onPick, addHref }: {
  areas: readonly Area[]; scores: Review["scores"]; picked?: Area | "all"; onPick: (a: Area) => void; addHref?: string;
}) {
  const checked = areas.filter(a => scores[a] != null);
  const missing = areas.filter(a => scores[a] == null);
  return <section className="rv-areas-wrap" id="review-scores" aria-labelledby="rv-areas-title">
    <h2 id="rv-areas-title">Scores by area</h2>
    <ul className="rv-areas">
      {checked.map((a, i) => {
        const Icon = AREA_ICON[a];
        return <li key={a} style={{ animationDelay: `${i * 40}ms` }}>
          <button type="button" data-tone={AREA_TONE[a]} aria-pressed={picked === a} title={`Show ${AREA_LABEL[a]} findings`} onClick={() => onPick(a)}>
            <span className="rv-area-icon" aria-hidden><Icon /></span>
            <span className="rv-area-name">{AREA_LABEL[a]}</span>
            <ScoreRing score={scores[a]} size={64} />
          </button>
        </li>;
      })}
      {missing.length > 0 && <li className="rv-missing">
        <div>
          <b>{countWord(missing.length)} more {missing.length === 1 ? "area needs" : "areas need"} your code</b>
          <span>{missing.map(a => AREA_LABEL[a]).join(", ")}</span>
        </div>
        {addHref && <Link className="action rv-add" href={addHref}><Plus size={18} aria-hidden />Add code</Link>}
      </li>}
    </ul>
  </section>;
}
