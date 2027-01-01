"use client";

import { useState } from "react";
import { GuideCard } from "@/components/public/GuideCard";
import type { Guide } from "@/lib/guides/types";

/** All guides with topic chips: pick a topic to see only its guides. */
export function GuideLibrary({ guides }: { guides: Guide[] }) {
  const topics = [...new Set(guides.map((g) => g.category))];
  const [topic, setTopic] = useState<string | null>(null);
  const shown = topic ? guides.filter((g) => g.category === topic) : guides;
  const chip = (value: string | null, label: string, count: number) => (
    <button key={label} type="button" aria-pressed={topic === value} onClick={() => setTopic(value)}
      className="gl-chip">{label} <span>{count}</span></button>
  );
  return (
    <section aria-labelledby="all-guides" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="all-guides" className="text-[1.625rem] font-bold">All technical guides ({guides.length})</h2>
        <p className="text-fg-muted" aria-live="polite">{topic ? `${shown.length} about ${topic.toLowerCase()}` : "Pick a topic to narrow the list"}</p>
      </div>
      <div role="group" aria-label="Topic" className="gl-chips">
        {chip(null, "All", guides.length)}
        {topics.map((t) => chip(t, t, guides.filter((g) => g.category === t).length))}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((guide) => <GuideCard key={guide.slug} guide={guide} />)}
      </div>
    </section>
  );
}
