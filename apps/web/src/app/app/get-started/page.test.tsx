import { session } from "@/lib/api";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import GetStarted from "./page";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/app/get-started/" }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  push.mockReset();
  vi.restoreAllMocks();
});

it("discloses processing, locks submitted input and retries only the failed review", async () => {
  const submitted: string[] = [];
  let failed = false;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/integrations")) return Response.json([]);
    if (path.endsWith("/workspaces")) return Response.json({ items: [{ id: "ws", name: "Team" }] });
    if (init?.method !== "POST") return Response.json({ items: [] });
    submitted.push(path);
    if (path.endsWith("/reviews") && !failed) {
      failed = true;
      return Response.json({ title: "Review unavailable" }, { status: 503 });
    }
    return Response.json({ id: path.endsWith("/reviews") ? "review" : "project" });
  });
  render(<Providers><GetStarted /></Providers>);
  fireEvent.change(await screen.findByLabelText(/Project name/), { target: { value: "Orders" } });
  fireEvent.click(screen.getByRole("radio", { name: "Public Git URL" }));
  fireEvent.click(screen.getByText("Express"));
  expect(screen.getByLabelText<HTMLInputElement>(/Project name/).value).toBe("Orders");
  fireEvent.click(screen.getByRole("radio", { name: "Requirements or idea" }));
  const text = "Order reporting service for local stores.";
  fireEvent.change(screen.getByLabelText(/Requirements or product description/), { target: { value: text } });
  fireEvent.click(screen.getByText("Continue"));
  fireEvent.click(screen.getByRole("radio", { name: "Live and growing" }));
  fireEvent.click(screen.getByRole("radio", { name: "Azure" }));
  expect(screen.getByText(/Your source will be stored/)).toBeTruthy();
  fireEvent.click(screen.getByText("Start review"));
  await screen.findByText("Review unavailable");
  fireEvent.click(screen.getByText("Back"));
  expect(screen.getByDisplayValue(text).matches(":disabled")).toBe(true);
  fireEvent.click(screen.getByText("Continue"));
  expect(screen.getByRole("radio", { name: "Live and growing", checked: true })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Azure", checked: true })).toBeTruthy();
  fireEvent.click(screen.getByText("Start review"));
  await waitFor(() => expect(push).toHaveBeenCalledWith("/app/reviews/detail/?id=review"));
  expect(submitted).toEqual([
    "/api/v1/projects", "/api/v1/projects/project/sources/requirements",
    "/api/v1/projects/project/reviews", "/api/v1/projects/project/reviews",
  ]);
});

it("retains a new workspace across a project failure without accepting a different workspace name", async () => {
  const submitted: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/integrations")) return Response.json([]);
    if (init?.method !== "POST") return Response.json({ items: [] });
    submitted.push(path);
    if (path.endsWith("/workspaces")) return Response.json({ id: "created" });
    return Response.json({ title: "Project name taken" }, { status: 409 });
  });
  render(<Providers><GetStarted /></Providers>);
  fireEvent.change(await screen.findByLabelText(/New workspace name/), { target: { value: "Team" } });
  fireEvent.change(screen.getByLabelText(/Project name/), { target: { value: "Orders" } });
  fireEvent.change(screen.getByLabelText(/Requirements or product description/), { target: { value: "Order reports for local stores." } });
  fireEvent.click(screen.getByText("Continue"));
  fireEvent.click(screen.getByText("Start review"));
  await screen.findByText("Project name taken");
  fireEvent.click(screen.getByText("Back"));
  expect(screen.getByText(/Workspace created · Team/)).toBeTruthy();
  expect(screen.queryByLabelText(/New workspace name/)).toBeNull();
  expect(screen.getByLabelText(/Project name/).matches(":disabled")).toBe(false);
  expect(submitted).toEqual(["/api/v1/workspaces", "/api/v1/projects"]);
});

it("stops before sending source material if another tab changes organization mid-setup", async () => {
  session.setOrg("original");
  const writes: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/integrations")) return Response.json([]);
    if (path.endsWith("/workspaces")) return Response.json({ items: [{ id: "ws", name: "Team" }] });
    if (init?.method !== "POST") return Response.json({ items: [] });
    writes.push(path);
    session.setOrg("other");
    return Response.json({ id: "project" });
  });
  render(<Providers><GetStarted /></Providers>);
  fireEvent.change(await screen.findByLabelText(/Project name/), { target: { value: "Orders" } });
  fireEvent.change(screen.getByLabelText(/Requirements or product description/), { target: { value: "Order reports for local stores." } });
  fireEvent.click(screen.getByText("Continue"));
  fireEvent.click(screen.getByText("Start review"));
  expect(await screen.findByText(/organization changed/)).toBeTruthy();
  expect(writes).toEqual(["/api/v1/projects"]);
  expect(push).not.toHaveBeenCalled();
});

function signIn(access: { organization: string[]; scopes: Record<string, string[]> }) {
  session.setOrg("team");
  const writes: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    if (init?.method === "POST") {
      writes.push(path);
      return Response.json({ id: "review" });
    }
    if (path.endsWith("/access/effective")) return Response.json(access);
    if (path.endsWith("/workspaces")) return Response.json({ items: [{ id: "ws", name: "Team" }, { id: "other", name: "Closed" }] });
    if (path.endsWith("/projects")) return Response.json({ items: [{ id: "shop", name: "Shop", workspace_id: "ws", archived_at: null }] });
    return Response.json([]);
  });
  render(<Providers><GetStarted /></Providers>);
  return writes;
}

it("lets someone who cannot create projects review an existing one", async () => {
  const writes = signIn({ organization: ["project:read", "repository:analyze"], scopes: {} });
  await screen.findByLabelText(/^Project/);
  expect(screen.queryByLabelText("Workspace")).toBeNull();
  expect([...screen.getByLabelText<HTMLSelectElement>(/^Project/).options].map((o) => o.text)).toEqual(["Shop"]);
  expect(screen.queryByLabelText(/Project name/)).toBeNull();
  fireEvent.change(screen.getByLabelText(/Requirements or product description/), { target: { value: "Order reports for local stores." } });
  fireEvent.click(screen.getByText("Continue"));
  expect(screen.getByText(/Add source to/)).toBeTruthy();
  fireEvent.click(screen.getByText("Start review"));
  await waitFor(() => expect(push).toHaveBeenCalled());
  expect(writes).toEqual(["/api/v1/projects/shop/sources/requirements", "/api/v1/projects/shop/reviews"]);
});

it("explains why a read-only member cannot start a review", async () => {
  signIn({ organization: ["project:read"], scopes: {} });
  expect(await screen.findByText("You cannot start reviews yet")).toBeTruthy();
  expect(screen.queryByText("Continue")).toBeNull();
});

it("confirms the latest archive before starting a review", async () => {
  signIn({ organization: ["project:read", "repository:analyze"], scopes: {} });
  expect((await screen.findByText("Continue")).matches(":disabled")).toBe(true);
  fireEvent.click(screen.getByText("Upload code (.zip)"));
  for (const name of ["orders.zip", "returns.zip"]) {
    if (name === "returns.zip") fireEvent.click(screen.getByText("Back"));
    fireEvent.change(screen.getByLabelText(/Code archive/), {
      target: { files: [new File(["source"], name)] },
    });
    fireEvent.click(screen.getByText("Continue"));
    expect(screen.getByText(name)).toBeTruthy();
  }
  expect(screen.queryByText("orders.zip")).toBeNull();
});


it("suggests the repository name until the user edits it", async () => {
  signIn({ organization: ["project:read", "project:create", "repository:analyze"], scopes: {} });
  fireEvent.click(await screen.findByRole("radio", { name: "Public Git URL" }));
  fireEvent.click(screen.getByText("Express"));
  expect(screen.getByLabelText<HTMLInputElement>(/Project name/).value).toBe("express");
});
