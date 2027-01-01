import type { Finding } from "@/lib/api";
import { AREA_ICON, AREA_TONE, RISK_LABEL } from "./areaArt";

export function FindingPicker({ items, selected, select }: {
  items: (Pick<Finding, "id" | "title" | "severity"> & Partial<Pick<Finding, "evidence" | "area">>)[];
  selected?: string;
  select: (id: string) => void;
}) {
  return (
    <ul className="fd-list max-h-[max(432px,65dvh)] overflow-y-auto" aria-label="Findings">
      {items.map(item => {
        const location = item.evidence?.find(entry => entry.path);
        const Icon = item.area ? AREA_ICON[item.area] : null;
        return (
          <li key={item.id}>
            <button id={`finding-row-${item.id}`} type="button" aria-pressed={selected === item.id} title={item.title}
              data-tone={item.area ? AREA_TONE[item.area] : "orange"} onClick={() => select(item.id)}>
              {Icon && <span className="fd-list-icon" aria-hidden><Icon /></span>}
              <span className="fd-list-text">
                <span className="fd-list-risk" data-severity={item.severity}>{RISK_LABEL[item.severity] ?? item.severity}</span>
                <span className="fd-list-title">{item.title}</span>
                {location && <code>{location.path}{location.line && `:${location.line}`}</code>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
