import { TONE_SOLID, toneFor } from "@/lib/palette";

/** Initials on a palette colour (white text at 4.5:1 or more) that stays the same for the same person. Decorative: always shown beside the name. */
export function Avatar({ name, id, size = "md" }: { name: string; id: string; size?: "sm" | "md" | "lg" }) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""].map((word) => [...(word ?? "")][0] ?? "").join("");
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold uppercase text-white ${size === "sm" ? "size-7 text-[11px]" : size === "lg" ? "size-10 text-[13px]" : "size-9 text-xs"} ${TONE_SOLID[toneFor(id)]}`}>{initials}</span>;
}
