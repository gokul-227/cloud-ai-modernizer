import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Finding, Review } from "@/lib/api";
import { ReportHero, verdict } from "./ReportHero";
import { AreaCards } from "./AreaCards";

const review = { finding_counts: {} } as unknown as Review;
const open = (...severities: string[]) => severities.map((severity, i) => ({ id: String(i), severity, status: "open" } as unknown as Finding));

it.each([
  [open("critical", "critical", "low"), "Two critical issues to fix first"],
  [open("high", "low"), "One high-risk issue to fix first"],
  [open("low", "medium"), "Good start: two small fixes left"],
  [open("low", "low", "low", "low"), "Four things to tidy up"],
  [open(), "All clear. Nothing open"],
])("leads with what is still open", (rows, text) => {
  expect(verdict(rows, review)).toBe(text);
});

it("calls the number an areas score and keeps it off green while a critical issue is open", () => {
  const html = renderToStaticMarkup(<ReportHero title="Orders review" crumbs={[["Reviews", "/app/reviews/"]]} meta="" status="Completed" headline="One critical issue to fix first" score={91} warn />);
  expect(html).toContain("Areas score");
  expect(html).toContain("It does not outweigh a critical issue");
  expect(html).not.toContain("#1e6b33");
});

it("puts every unchecked area in one card with one way to add code", () => {
  const html = renderToStaticMarkup(<AreaCards areas={["security", "cloud", "cost"]} scores={{ security: 90 } as Review["scores"]} onPick={() => {}} addHref="/app/projects/detail/?id=p1#repository" />);
  expect(html).toContain("Two more areas need your code");
  expect(html.match(/Add code/g)).toHaveLength(1);
  expect(html).not.toContain("Not checked");
});
