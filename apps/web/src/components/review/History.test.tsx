import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Review } from "@/lib/api";
import { History } from "./History";

it("compares completed reviews including zero values", () => {
  const rows = [
    { status: "completed", overall_score: 9, open_findings: 0 },
    { status: "failed" },
    { status: "completed", overall_score: 0, open_findings: 4 },
  ] as Review[];
  expect(renderToStaticMarkup(<History rows={rows} />)).toContain("Score +9 · Open findings -4");
});

it("compares the chosen review with the one before it and says which way is better", () => {
  const rows = [
    { id: "c", status: "completed", overall_score: 90, open_findings: 1, created_at: "2027-01-03T00:00:00Z" },
    { id: "b", status: "completed", overall_score: 80, open_findings: 3, created_at: "2027-01-02T00:00:00Z" },
    { id: "a", status: "completed", overall_score: 70, open_findings: 2, created_at: "2027-01-01T00:00:00Z" },
  ] as Review[];
  const html = renderToStaticMarkup(<History rows={rows} current="b" />);
  expect(html).toContain("Score +10 · Open findings +1");
  expect(html).toContain('data-change="better"');
  expect(html).toContain('data-change="worse"');
  expect(renderToStaticMarkup(<History rows={rows} current="a" />)).toBe("");
});
