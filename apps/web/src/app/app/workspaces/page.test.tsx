import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Workspaces from "./page";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("names the workspace and requires confirmation before archiving it", async () => {
  const workspace = { id: "ws-one", name: "Platform team", slug: "platform-team", archived_at: null, created_at: "2026-01-01T00:00:00Z" };
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("/workspaces") && init?.method === "PATCH") return Response.json({ ...workspace, archived_at: "2026-02-01T00:00:00Z" });
    if (url.includes("/workspaces")) return Response.json({ items: [workspace], next_cursor: null });
    if (url.includes("/projects")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/audit-events")) return Response.json({ items: [] });
    if (url.includes("/members")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Workspaces /></Providers>);
  await screen.findAllByText("Platform team");
  fireEvent.click(screen.getByRole("button", { name: "Archive" }));
  expect(screen.getByRole("dialog").textContent).toContain("Platform team");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(fetcher.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Archive" }));
  fireEvent.click(screen.getByRole("button", { name: "Archive workspace" }));
  await vi.waitFor(() => expect(fetcher.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(true));
});

it("shows a retry action when workspaces cannot be loaded", async () => {
  let attempts = 0;
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/workspaces")) {
      attempts += 1;
      return attempts === 1 ? Response.json({ title: "Forbidden" }, { status: 403 }) : Response.json({ items: [], next_cursor: null });
    }
    if (url.includes("/projects")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/audit-events")) return Response.json({ items: [] });
    if (url.includes("/members")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Workspaces /></Providers>);
  fireEvent.click((await screen.findAllByRole("button", { name: "Retry" }))[0]);
  await screen.findByText("No workspaces yet");
  expect(attempts).toBeGreaterThanOrEqual(2);
  expect(fetcher).toHaveBeenCalled();
});

it("counts a single project in the singular", async () => {
  const workspace = { id: "ws-one", name: "Platform team", slug: "platform-team", archived_at: null, created_at: "2026-01-01T00:00:00Z" };
  const project = { id: "p1", name: "Orders", slug: "orders", workspace_id: "ws-one", description: null, archived_at: null, created_at: "2026-01-01T00:00:00Z" };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/workspaces")) return Response.json({ items: [workspace], next_cursor: null });
    if (url.includes("/projects")) return Response.json({ items: [project], next_cursor: null });
    if (url.includes("/members")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Workspaces /></Providers>);
  expect(await screen.findByText("1 project")).toBeTruthy();
});
