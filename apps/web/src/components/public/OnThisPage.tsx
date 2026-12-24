"use client";

import { useEffect, useState } from "react";

const idFor = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** Contents list built from the article's own section headings, with the section in view highlighted. */
export function OnThisPage({ rootSelector = ".public-content" }: { rootSelector?: string }) {
  const [items, setItems] = useState<{ id: string; text: string }[]>([]);
  const [active, setActive] = useState("");

  useEffect(() => {
    const root = document.querySelector(rootSelector);
    if (!root) return;
    // Only real article sections (a section with an id) count; panels such as FAQs or related links do not.
    const headings = [...root.querySelectorAll<HTMLHeadingElement>("section[id] > h2, section[id] > * > h2")].filter((h) => h.textContent?.trim() && h.closest("section[id]")?.querySelector("h2") === h);
    const used = new Set<string>();
    const found = headings.map((h) => {
      const section = h.closest("section[id]") as HTMLElement;
      let id = section.id || idFor(h.textContent ?? "") || "section";
      while (used.has(id)) id += "-x";
      used.add(id);
      section.style.scrollMarginTop = "72px";
      return { id, text: h.textContent!.trim(), el: section };
    });
    // Reading the DOM is the only source for headings in statically rendered articles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setItems(found.map(({ id, text }) => ({ id, text })));
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-64px 0px -60% 0px" },
    );
    found.forEach((f) => observer.observe(f.el));
    return () => observer.disconnect();
  }, [rootSelector]);

  if (items.length < 2) return null;
  return (
    <nav aria-label="On this page" className="panel p-3">
      <h2 className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-fg-muted">On this page</h2>
      <ul className="space-y-0.5 text-sm">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={active === item.id ? "location" : undefined}
              className={`block rounded-md px-2 py-1.5 hover:bg-hover ${active === item.id ? "bg-tint font-semibold text-link" : "text-fg"}`}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
