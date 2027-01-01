import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// Subject tones come from the category palette; status tones (red, amber, green) keep their meaning.
const TONES = {
  blue: "bg-cat-orange-soft text-cat-orange", purple: "bg-cat-plum-soft text-cat-plum", teal: "bg-cat-teal-soft text-cat-teal",
  gold: "bg-cat-gold-soft text-cat-gold", slate: "bg-pressed text-fg-muted",
  green: "bg-[#e6f4ea] text-[#1e6b33] dark:bg-[#1f3a26] dark:text-[#8fd6a2]",
  amber: "bg-[#fef4d6] text-[#7a5300] dark:bg-[#3d3216] dark:text-[#f5cf6b]",
  red: "bg-[#fde7eb] text-[#b0122e] dark:bg-[#4a1a23] dark:text-[#ff9aab]",
};
export type Tone = keyof typeof TONES;

export function IconTile({ icon: Icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${TONES[tone]}`}><Icon size={18} aria-hidden /></span>;
}

/** A row of figures read from the API. Pass "–" for a value that could not be loaded. */
export function StatTiles({ items }: { items: { icon: LucideIcon; label: string; value: ReactNode; tone: Tone }[] }) {
  return (
    <ul className={`mb-3 grid grid-cols-2 gap-3 ${items.length === 3 ? "sm:grid-cols-3 [&>:last-child]:max-sm:col-span-2" : "lg:grid-cols-4"}`}>
      {items.map(({ icon, label, value, tone }) => (
        <li key={label} data-stat={(value === 0 || value === "0") && (tone === "red" || tone === "amber") ? "slate" : tone} className="panel flex items-center gap-3 p-3">
          {/* A status colour on a zero figure would signal a problem that is not there. */}
          <IconTile icon={icon} tone={value === 0 || value === "0" ? "slate" : tone} />
          <div className="flex min-w-0 flex-col-reverse">
            <p className="text-xs text-fg-muted">{label}</p>
            <p className={`break-words font-bold tabular-nums ${typeof value === "string" && value.length > 12 ? "text-sm leading-5" : "text-lg leading-6"}`}>{value}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Short explanations beside an icon, for pages where people may not know what the thing is for. */
export function InfoTiles({ items }: { items: { icon: LucideIcon; title: string; text: string; tone: Tone }[] }) {
  return (
    <ul className="mb-3 grid gap-3 sm:grid-cols-3">
      {items.map(({ icon, title, text, tone }) => (
        <li key={title} data-stat={tone} className="panel flex items-start gap-3 p-3">
          <IconTile icon={icon} tone={tone} />
          <div><p className="text-sm font-semibold">{title}</p><p className="mt-1 text-xs text-fg-muted">{text}</p></div>
        </li>
      ))}
    </ul>
  );
}
