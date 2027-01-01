import { TONE_CHIP, categoryLook } from "@/lib/palette";

/** Coloured category label; a category always has the same colour. */
export function CategoryChip({ category }: { category: string }) {
  return <span data-tone={categoryLook(category)[0]} className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE_CHIP[categoryLook(category)[0]]}`}>{category}</span>;
}
