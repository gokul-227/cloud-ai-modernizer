import type { PublicPagePath } from "@/lib/publicPages";

export type GuideSection = {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  checklist?: string[];
  code?: { label?: string; content: string };
};

export type Guide = {
  faq: { question: string; answer: string }[];
  slug: string;
  path: PublicPagePath;
  title: string;
  headline: string;
  summary: string;
  category: string;
  datePublished: string;
  readingMinutes: number;
  keywords: string[];
  intro: string[];
  sections: GuideSection[];
  howProductHelps: {
    intro: string;
    points: string[];
    primaryProductPath: PublicPagePath;
    primaryProductLabel: string;
  };
  relatedGuideSlugs: string[];
  relatedProductPaths: { path: PublicPagePath; label: string }[];
};
