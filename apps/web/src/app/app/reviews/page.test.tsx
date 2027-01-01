import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Reviews from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/app/reviews/" }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const none = { total: 0, in_progress: 0, completed: 0, failed: 0, projects_reviewed: 0, average_score: null, findings: { critical: 0, high: 0, medium: 0, low: 0, info: 0 } };

it("links empty review and finding states to starting a review", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async input =>
    Response.json(String(input).endsWith("/summary") ? none : { items: [], next_cursor: null, total: 0 }));
  render(<Providers><Reviews /></Providers>);
  expect(await screen.findByText("No reviews yet")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Start your first review" }).getAttribute("href")).toBe("/app/get-started");
  expect(await screen.findByText("No completed reviews yet")).toBeTruthy();
  expect(screen.getAllByRole("link", { name: "Start a review" }).some(link => link.getAttribute("href") === "/app/get-started")).toBe(true);
});

const review = (id: string, project_name: string) => ({
  id, project_id: `project-${id}`, project_name, status: "completed", stage: null, product_stage: "early", target_cloud: "aws", source_ids: [],
  profile: {}, scores: {}, overall_score: 70, summary: null, coverage: {}, error: null, created_at: "2026-01-01T00:00:00Z",
  started_at: null, finished_at: null, finding_counts: {},
});

it("counts every review, loads the next page and searches on the server", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = new URL(String(input), "http://api.test");
    if (url.pathname.endsWith("/summary")) return Response.json({ ...none, total: 120, completed: 118, failed: 2, projects_reviewed: 60, average_score: 71.6, findings: { ...none.findings, critical: 3, high: 9 } });
    if (url.searchParams.get("q")) return Response.json({ items: [review("old", "Old ledger")], next_cursor: null, total: 1 });
    if (url.searchParams.get("cursor") === "next") return Response.json({ items: [review("b", "Second page")], next_cursor: null, total: 2 });
    return Response.json({ items: [review("a", "First page")], next_cursor: "next", total: 2 });
  });
  render(<Providers><Reviews /></Providers>);
  await screen.findByText("First page");
  expect(await screen.findByText("Showing 1 of 2")).toBeTruthy();
  for (const figure of ["72", "12"]) expect(await screen.findByText(figure)).toBeTruthy();
  expect(screen.getByRole("button", { name: /^All/ }).textContent).toContain("120");
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  await screen.findByText("Second page");
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Search by project name"), { target: { value: "old" } });
  await screen.findByText("Old ledger");
  fireEvent.click(screen.getByRole("button", { name: /^Failed/ }));
  await vi.waitFor(() => expect(fetcher.mock.calls.some(([url]) => /status=failed&q=old/.test(String(url)))).toBe(true));
});
