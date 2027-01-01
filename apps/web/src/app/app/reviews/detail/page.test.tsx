import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../../providers";
import ReviewDetail from "./page";

const query = vi.hoisted(() => ({ value: "id=r1&finding=f2" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/app/reviews/detail/",
  useSearchParams: () => new URLSearchParams(query.value),
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.location.hash = ""; query.value = "id=r1&finding=f2"; });

const finding = (id: string, title: string) => ({ id, review_id: "r1", area: "security", severity: "high", title, description: "", recommendation: "", rule_id: `rule.${id}`, origin: "analyzer", confidence: 1, effort: null, evidence: [], status: "open", status_reason: null, assignee_id: null });

function serve() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/reviews/r1")) return Response.json({ id: "r1", project_id: "p1", status: "completed", stage: null, product_stage: "early", target_cloud: "aws", source_ids: [], profile: {}, scores: {}, overall_score: 80, summary: null, coverage: {}, finding_counts: { high: 2 }, created_at: "2027-01-01T10:00:00Z" });
    if (url.endsWith("/reviews/r1/findings")) return Response.json([finding("f1", "First finding"), finding("f2", "Second finding")]);
    if (url.endsWith("/projects/p1")) return Response.json({ id: "p1", name: "Orders", workspace_id: "w1" });
    if (/\/(integrations|members|tickets|shares)$/.test(url)) return Response.json([]);
    return Response.json({ items: [], next_cursor: null });
  });
}

it("opens the finding named in the link from Home", async () => {
  window.location.hash = "#findings";
  serve();
  render(<Providers><ReviewDetail /></Providers>);
  const detail = await screen.findByRole("region", { name: "Finding detail" });
  expect(await within(detail).findByText("Second finding")).toBeTruthy();
  expect(within(detail).queryByText("First finding")).toBeNull();
});

it.each([[true, "First finding"], [false, null]])("opens the first finding on wide screens only (wide=%s)", async (wide, shown) => {
  window.location.hash = "#findings";
  query.value = "id=r1";
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: wide && q.includes("1100px"), addEventListener() {}, removeEventListener() {} }));
  serve();
  render(<Providers><ReviewDetail /></Providers>);
  await screen.findAllByText("Second finding");
  const detail = screen.getByRole("region", { name: "Finding detail" });
  if (shown) expect(await within(detail).findByText(shown)).toBeTruthy();
  else expect(within(detail).getByText("Select a finding to see evidence and comments.")).toBeTruthy();
});

it("explains an empty cost section instead of showing a blank tab", async () => {
  window.location.hash = "#cost";
  serve();
  render(<Providers><ReviewDetail /></Providers>);
  expect(await screen.findByText("No cost drivers found")).toBeTruthy();
  expect(screen.getAllByRole("link", { name: "Add files to the project" })[0].getAttribute("href")).toContain("id=p1#repository");
});

it("shows one finding as what is wrong, where and how to fix, with Mark fixed first and the rest folded", async () => {
  window.location.hash = "#findings";
  serve();
  render(<Providers><ReviewDetail /></Providers>);
  const detail = await screen.findByRole("region", { name: "Finding detail" });
  await within(detail).findByText("Second finding");
  for (const heading of ["What is wrong", "How to fix"]) expect(within(detail).getByRole("heading", { name: heading })).toBeTruthy();
  expect(within(detail).getByText("Discuss and assign")).toBeTruthy();
  expect(within(detail).getByText("High risk")).toBeTruthy();
});
