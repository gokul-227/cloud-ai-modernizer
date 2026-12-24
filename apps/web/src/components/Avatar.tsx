// Flat, muted fills with white text (all at least 4.5:1). The same person always gets the same colour.
const TILES = ["bg-[#0b6861]", "bg-[#3d5a80]", "bg-[#6b4e9b]", "bg-[#8a4b2a]", "bg-[#2f6b3f]", "bg-[#505357]"];

/** Initials on a colour that stays the same for the same person. Decorative: always shown beside the name. */
export function Avatar({ name, id, size = "md" }: { name: string; id: string; size?: "sm" | "md" | "lg" }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((word) => [...(word ?? "")][0] ?? "").join("");
  const tile = TILES[[...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TILES.length];
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold uppercase text-white ${size === "sm" ? "size-7 text-[11px]" : size === "lg" ? "size-10 text-[13px]" : "size-9 text-xs"} ${tile}`}>{initials}</span>;
}
