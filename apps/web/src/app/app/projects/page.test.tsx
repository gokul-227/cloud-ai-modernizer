import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Projects from "./page";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function renderProjects(fetcher: typeof fetch) {
  vi.spyOn(globalThis, "fetch").mockImplementation(fetcher);
  return render(<Providers><Projects /></Providers>);
}

it("explains the empty projects list and links to the first review flow", async () => {
  renderProjects(async input => {
    const url = String(input);
    if (url.includes("/workspaces")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/reviews")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/projects")) return Response.json({ items: [], next_cursor: null });
    return Response.json([]);
  });
  expect(await screen.findByText("Your project list is ready")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Start a review" }).getAttribute("href")).toBe("/app/get-started");
});

it("retries a failed project query and renders its empty state", async () => {
  let projectAttempts = 0;
  renderProjects(async input => {
    const url = String(input);
    if (url.includes("/workspaces")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/reviews")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/projects")) {
      projectAttempts += 1;
      return projectAttempts === 1 ? Response.json({ title: "Forbidden" }, { status: 403 }) : Response.json({ items: [], next_cursor: null });
    }
    return Response.json([]);
  });
  fireEvent.click((await screen.findAllByRole("button", { name: "Retry" }))[0]);
  expect(await screen.findByText("Your project list is ready")).toBeTruthy();
  expect(projectAttempts).toBeGreaterThanOrEqual(2);
});

it("keeps project review status honest when the review query fails and offers retry", async () => {
  let reviewAttempts = 0;
  renderProjects(async input => {
    const url = String(input);
    if (url.includes("/workspaces")) return Response.json({ items: [{ id: "w1", name: "Platform", created_at: "2026-01-01T00:00:00Z" }], next_cursor: null });
    if (url.includes("/projects")) return Response.json({ items: [{ id: "p1", name: "Portal", workspace_id: "w1", created_at: "2026-01-01T00:00:00Z" }], next_cursor: null });
    if (url.includes("/reviews/summary")) return Response.json({ total: 0 });
    if (url.includes("/reviews")) {
      reviewAttempts += 1;
      return reviewAttempts === 1 ? Response.json({ title: "Unavailable" }, { status: 503 }) : Response.json({ items: [], next_cursor: null });
    }
    return Response.json([]);
  });
  expect(await screen.findByText("Review status unavailable")).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByText("Not reviewed yet")).toBeTruthy();
});

it("shows the true total, loads more projects and can list archived ones", async () => {
  const project = (id: string, archived_at: string | null = null) => ({ id, name: `Project ${id}`, workspace_id: "w1", created_at: "2026-01-01T00:00:00Z", archived_at });
  const asked: string[] = [];
  renderProjects(async input => {
    const url = new URL(String(input), "http://api.test");
    if (url.pathname.endsWith("/reviews/summary")) return Response.json({ total: 400 });
    if (url.pathname.endsWith("/reviews")) {
      asked.push(url.searchParams.getAll("project_id").join());
      return Response.json({ items: [], next_cursor: null, total: 0 });
    }
    if (url.pathname.endsWith("/projects")) {
      if (url.searchParams.get("include_archived")) return Response.json({ items: [project("old", "2026-02-01T00:00:00Z")], next_cursor: null, total: 1 });
      return Response.json(url.searchParams.get("cursor") ? { items: [project("two")], next_cursor: null, total: 2 } : { items: [project("one")], next_cursor: "n", total: 2 });
    }
    if (url.pathname.endsWith("/workspaces")) return Response.json({ items: [], next_cursor: null });
    return Response.json([]);
  });
  await screen.findByText("Project one");
  expect(screen.getByText("2 projects")).toBeTruthy();
  expect(await screen.findByText("400 reviews")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  await screen.findByText("Project two");
  await vi.waitFor(() => expect(asked).toEqual(["one", "two"]));
  fireEvent.click(screen.getByLabelText("Show archived"));
  expect(await screen.findByText("Archived")).toBeTruthy();
});

it("opens the new project form on demand and keeps what was typed when it is closed", async () => {
  renderProjects(async input => {
    const url = String(input);
    if (url.includes("/workspaces")) return Response.json({ items: [{ id: "w1", name: "Team", project_count: 0 }], next_cursor: null });
    if (url.includes("/projects") || url.includes("/reviews")) return Response.json({ items: [], next_cursor: null });
    return Response.json([]);
  });
  expect(screen.queryByLabelText("Name")).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Billing" } });
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "New project" }));
  expect((await screen.findByLabelText("Name") as HTMLInputElement).value).toBe("Billing");
});
