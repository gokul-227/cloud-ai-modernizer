import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../../providers";
import ReviewDetail from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/app/reviews/detail/",
  useSearchParams: () => new URLSearchParams("id=r1&finding=f2"),
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.location.hash = ""; });

const finding = (id: string, title: string) => ({ id, review_id: "r1", area: "security", severity: "high", title, description: "", recommendation: "", rule_id: `rule.${id}`, origin: "analyzer", confidence: 1, effort: null, evidence: [], status: "open", status_reason: null, assignee_id: null });

it("opens the finding named in the link from Home", async () => {
  window.location.hash = "#findings";
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/reviews/r1")) return Response.json({ id: "r1", project_id: "p1", status: "completed", stage: null, product_stage: "early", target_cloud: "aws", source_ids: [], profile: {}, scores: {}, overall_score: 80, summary: null, coverage: {}, finding_counts: { high: 2 }, created_at: "2027-01-01T10:00:00Z" });
    if (url.endsWith("/reviews/r1/findings")) return Response.json([finding("f1", "First finding"), finding("f2", "Second finding")]);
    if (url.endsWith("/projects/p1")) return Response.json({ id: "p1", name: "Orders", workspace_id: "w1" });
    if (/\/(integrations|members|tickets|shares)$/.test(url)) return Response.json([]);
    return Response.json({ items: [], next_cursor: null });
  });
  render(<Providers><ReviewDetail /></Providers>);
  const detail = await screen.findByRole("region", { name: "Finding detail" });
  expect(await within(detail).findByText("Second finding")).toBeTruthy();
  expect(within(detail).queryByText("First finding")).toBeNull();
});
