import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

const TONES = {
  blue: "from-blue-500 to-cyan-500", purple: "from-violet-500 to-indigo-500", green: "from-emerald-500 to-teal-500",
  amber: "from-amber-500 to-orange-500", red: "from-rose-500 to-red-500", slate: "from-slate-500 to-slate-600",
};
export type Tone = keyof typeof TONES;

export function IconTile({ icon: Icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return <span className={`grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white ${TONES[tone]}`}><Icon size={19} aria-hidden /></span>;
}

/** A row of figures read from the API. Pass "–" for a value that could not be loaded. */
export function StatTiles({ items }: { items: { icon: LucideIcon; label: string; value: ReactNode; tone: Tone }[] }) {
  return (
    <ul className={`mb-3 grid grid-cols-2 gap-3 ${items.length === 3 ? "sm:grid-cols-3 [&>:last-child]:max-sm:col-span-2" : "lg:grid-cols-4"}`}>
      {items.map(({ icon, label, value, tone }) => (
        <li key={label} className="panel flex items-center gap-3 p-3">
          <IconTile icon={icon} tone={tone} />
          <div className="flex min-w-0 flex-col-reverse">
            <p className="text-xs text-slate-500">{label}</p>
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
        <li key={title} className="panel flex items-start gap-3 p-3">
          <IconTile icon={icon} tone={tone} />
          <div><p className="text-sm font-semibold">{title}</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{text}</p></div>
        </li>
      ))}
    </ul>
  );
}
