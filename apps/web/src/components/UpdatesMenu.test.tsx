import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { UpdatesMenu } from "./UpdatesMenu";

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });
const review = (id: string, status: string, finished_at: string | null, extra = {}) =>
  ({ id, status, finished_at, created_at: "2027-01-01T08:00:00Z", project_id: "p", project_name: `App ${id}`, overall_score: null, stage: null, ...extra });
const open = (items: unknown[]) => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ items, next_cursor: null, total: items.length }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><UpdatesMenu org="team" /></QueryClientProvider>);
};

it("counts reviews that ended since the last look and links to each result", async () => {
  localStorage.setItem("acf.updates-seen.team", "2027-01-01T09:00:00Z");
  open([review("a", "completed", "2027-01-01T10:00:00Z", { overall_score: 71 }), review("b", "failed", "2027-01-01T11:00:00Z"), review("c", "completed", "2027-01-01T08:30:00Z")]);
  fireEvent.click(await screen.findByRole("button", { name: "Updates, 2 new" }));
  expect(screen.getByRole("menuitem", { name: /App a is ready/ }).getAttribute("href")).toContain("id=a");
  expect(screen.getByRole("menuitem", { name: /App b could not be reviewed/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Updates, 2 new" }));
  expect(screen.getByRole("button", { name: "Updates" })).toBeTruthy();
});

it("shows a running review, and starts with nothing new on the first visit", async () => {
  open([review("a", "running", null), review("b", "completed", "2026-12-01T10:00:00Z")]);
  expect(await screen.findByRole("button", { name: "Updates, 1 running" })).toBeTruthy();
});

it("leads to the first review when there is nothing yet", async () => {
  open([]);
  fireEvent.click(screen.getByRole("button", { name: "Updates" }));
  expect((await screen.findByRole("link", { name: "Start a review" })).getAttribute("href")).toContain("/app/get-started");
});
