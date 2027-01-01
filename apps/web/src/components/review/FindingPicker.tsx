import type { Finding } from "@/lib/api";

export function FindingPicker({ items, selected, select }: {
  items: Pick<Finding, "id" | "title" | "severity">[];
  selected?: string;
  select: (id: string) => void;
}) {
  return (
    <ul className="max-h-[max(432px,65dvh)] overflow-y-auto" aria-label="Findings">
      {items.map(item => (
        <li key={item.id}>
          <button id={`finding-row-${item.id}`} type="button" aria-pressed={selected === item.id} title={item.title}
            className="flex h-11 w-full items-center gap-2 rounded-md px-2 text-left -outline-offset-2 hover:bg-hover aria-pressed:bg-tint aria-pressed:text-link min-[1100px]:h-9"
            onClick={() => select(item.id)}>
            <span className="w-14 shrink-0 whitespace-nowrap text-xs font-semibold capitalize">{item.severity}</span>
            <span className="truncate">{item.title}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
