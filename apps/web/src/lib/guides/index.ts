import { migrationGuides } from "./migrations";
import { GUIDES_PART_1 } from "./part1";
import { GUIDES_PART_2 } from "./part2";
import type { Guide } from "./types";

export type { Guide, GuideSection } from "./types";

export const longFormGuides = [...GUIDES_PART_1, ...GUIDES_PART_2];
export const GUIDES: Guide[] = [...longFormGuides, ...migrationGuides];

export function getGuide(slug: string): Guide {
  const guide = GUIDES.find((item) => item.slug === slug);
  if (!guide) throw new Error(`Unknown guide slug: ${slug}`);
  return guide;
}

export function countGuideWords(guide: Guide): number {
  const parts: string[] = [
    guide.headline,
    guide.summary,
    ...guide.intro,
    guide.howProductHelps.intro,
    ...guide.howProductHelps.points,
  ];
  for (const section of guide.sections) {
    parts.push(section.heading);
    if (section.paragraphs) parts.push(...section.paragraphs);
    if (section.bullets) parts.push(...section.bullets);
    if (section.checklist) parts.push(...section.checklist);
    if (section.code) parts.push(section.code.content);
  }
  return parts
    .join(" ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}
