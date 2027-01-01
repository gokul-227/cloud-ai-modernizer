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
