import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "globals.css"), "utf8");
const layout = readFileSync(join(__dirname, "app", "layout.tsx"), "utf8");

describe("phone card layout", () => {
  it("runs top-level app cards edge to edge under 680px with square corners", () => {
    const block = css.slice(css.indexOf("@media (width < 680px)"));
    expect(block).toMatch(/#app-main \.panel:not\(\.panel \.panel, :is\(\[class\^="grid-cols-"\], \[class\*=" grid-cols-"\], \[class\*="sm:grid-cols-"\]\) > \.panel[^{]*\{ margin-inline: -0\.75rem; border-radius: 0; \}/);
  });

  it("keeps the app gutter equal to the card bleed until 680px", () => {
    const mains = layout.match(/<main id="app-main"[^>]*>/g) ?? [];
    const padded = mains.filter(main => main.includes("px-3"));
    expect(padded.length).toBeGreaterThan(0);
    for (const main of padded) {
      expect(main).toContain("min-[680px]:px-6");
      expect(main).not.toContain("sm:px-6");
    }
  });
});

describe("links in running text", () => {
  it("keeps links inside paragraphs inline so sentences do not break around them", () => {
    expect(css).toMatch(/:is\(p, dd, figcaption, blockquote\) a \{ display: inline; \}/);
    expect(css.indexOf(":is(p, dd, figcaption, blockquote) a")).toBeGreaterThan(css.indexOf("a { display: inline-block; }"));
  });

  it("gives standalone links the 44px phone target", () => {
    const phone = css.slice(css.indexOf("@media (width < 640px)"));
    expect(phone).toMatch(/a \{ min-height: 44px; align-content: center; \}/);
  });
});
