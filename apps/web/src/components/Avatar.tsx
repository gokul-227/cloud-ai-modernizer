const TILES = [
  "from-blue-600 to-cyan-700", "from-violet-600 to-indigo-600", "from-emerald-700 to-teal-700",
  "from-orange-700 to-amber-700", "from-pink-600 to-rose-600", "from-fuchsia-700 to-purple-600",
];

/** Initials on a colour that stays the same for the same person. Decorative: always shown beside the name. */
export function Avatar({ name, id }: { name: string; id: string }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((word) => [...(word ?? "")][0] ?? "").join("");
  const tile = TILES[[...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TILES.length];
  return <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br text-xs font-bold uppercase text-white ${tile}`}>{initials}</span>;
}
