import type { Finding } from "@/lib/api";

export function FindingPicker({ items, selected, select }: {
  items: (Pick<Finding, "id" | "title" | "severity"> & Partial<Pick<Finding, "evidence">>)[];
  selected?: string;
  select: (id: string) => void;
}) {
  return (
    <ul className="max-h-[max(432px,65dvh)] overflow-y-auto" aria-label="Findings">
      {items.map(item => {
        const location = item.evidence?.find(entry => entry.path);
        return (
          <li key={item.id}>
            <button id={`finding-row-${item.id}`} type="button" aria-pressed={selected === item.id} title={item.title}
              className="grid w-full gap-1 py-3 rounded-md px-2 text-left -outline-offset-2 hover:bg-hover aria-pressed:bg-tint aria-pressed:text-link"
              onClick={() => select(item.id)}>
              <span className="whitespace-nowrap text-sm text-link font-semibold capitalize">{item.severity}</span>
              <span className="font-semibold [overflow-wrap:anywhere]">{item.title}</span>
              {location && <code className="text-sm [overflow-wrap:anywhere]">{location.path}{location.line && `:${location.line}`}</code>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
