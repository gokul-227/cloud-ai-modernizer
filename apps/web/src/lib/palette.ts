import type { ArtScene } from "@/components/Art";

// Category palette shared by illustrations, chips, tiles and charts. Mirrors the --cat-* tokens in globals.css.
// Each category keeps the same colour everywhere it appears.
export type Tone = "orange" | "coral" | "gold" | "teal" | "plum" | "ink";

export const TONES: Tone[] = ["orange", "teal", "plum", "gold", "coral", "ink"];

/** Gradient stops for decorative artwork (no text sits on these). */
export const TONE_STOPS: Record<Tone, [string, string]> = {
  orange: ["#d97757", "#e9a23b"],
  coral: ["#b5512f", "#d97757"],
  gold: ["#e9a23b", "#f5c46b"],
  teal: ["#0f766e", "#2dd4bf"],
  plum: ["#7e3a83", "#c084fc"],
  ink: ["#1f1b16", "#78716c"],
};

/** Soft background + strong text, both themes, via tokens. */
export const TONE_CHIP: Record<Tone, string> = {
  orange: "bg-cat-orange-soft text-cat-orange",
  coral: "bg-cat-coral-soft text-cat-coral",
  gold: "bg-cat-gold-soft text-cat-gold",
  teal: "bg-cat-teal-soft text-cat-teal",
  plum: "bg-cat-plum-soft text-cat-plum",
  ink: "bg-cat-ink-soft text-cat-ink",
};

/** Solid fills that reach 4.5:1 with white text. */
export const TONE_SOLID: Record<Tone, string> = {
  orange: "bg-cat-orange-solid", coral: "bg-cat-coral-solid", gold: "bg-cat-gold-solid",
  teal: "bg-cat-teal-solid", plum: "bg-cat-plum-solid", ink: "bg-cat-ink-solid dark:bg-[#57534e]",
};

/** Stable tone for any label (categories, companies, people). */
export function toneFor(key: string): Tone {
  return TONES[[...key].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TONES.length];
}

/** Guide and topic categories: each always shows the same colour and picture. */
export const CATEGORY_LOOK: Record<string, [Tone, ArtScene]> = {
  "Migration guide": ["orange", "plan"], Architecture: ["teal", "cloud"], "Data Engineering": ["plum", "data"],
  Assessment: ["coral", "reviews"], "Runtime Upgrade": ["gold", "code"], Security: ["ink", "security"], Planning: ["orange", "plan"],
};
export function categoryLook(category: string): [Tone, ArtScene] {
  return CATEGORY_LOOK[category] ?? [toneFor(category), "guide"];
}
