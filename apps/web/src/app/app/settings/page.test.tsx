import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Settings from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/app/settings/" }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("requires the named organization slug before deleting the organization", async () => {
  const org = { id: "org-1", name: "Northwind", slug: "northwind", created_at: "2026-01-01T00:00:00Z" };
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes("/organizations/current") && init?.method === "DELETE") return new Response(null, { status: 204 });
    if (url.includes("/organizations/current")) return Response.json(org);
    if (url.includes("/members")) return Response.json([]);
    if (url.includes("/roles")) return Response.json([]);
    if (url.includes("/workspaces") || url.includes("/projects")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/audit-events")) return Response.json({ items: [] });
    return Response.json({});
  });
  render(<Providers><Settings /></Providers>);
  expect((await screen.findByLabelText(/Keep new code archives/)).textContent).toContain("30 days");
  fireEvent.click(await screen.findByRole("button", { name: "Delete organization" }));
  let dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Type the organization slug to confirm"), { target: { value: "northwind" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete organization" }));
  dialog = screen.getByRole("dialog");
  const slugInput = within(dialog).getByLabelText("Type the organization slug to confirm") as HTMLInputElement;
  expect(slugInput.value).toBe("");
  const confirm = within(dialog).getByRole("button", { name: "Delete organization" });
  expect((confirm as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(slugInput, { target: { value: "northwind" } });
  expect((confirm as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(confirm);
  await vi.waitFor(() => expect(fetcher.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true));
  await screen.findByText(/Opening your organizations/);
  const count = fetcher.mock.calls.length;
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fetcher.mock.calls.length).toBe(count);
});

it("lines up the general settings fields from the top", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/organizations/current")) return Response.json({ id: "org-1", name: "Northwind", slug: "northwind", created_at: "2026-01-01T00:00:00Z" });
    if (url.includes("/workspaces") || url.includes("/projects")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/audit-events")) return Response.json({ items: [] });
    return Response.json([]);
  });
  render(<Providers><Settings /></Providers>);
  const form = await screen.findByRole("form", { name: "General settings" });
  expect(form.className).toContain("items-start");
  expect(form.className).not.toContain("items-end");
});

it("explains why the only owner cannot leave and disables the button", async () => {
  const { session } = await import("@/lib/api");
  session.setToken("t"); session.setOrg("org-1");
  const owner = (id: string, role_key: string) => ({ user_id: id, display_name: id, email: `${id}@example.org`, role_key, role_name: role_key });
  let members = [owner("me", "org_owner"), owner("dev", "developer")];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/api/v1/me")) return Response.json({ display_name: "me", email: "me@example.org", memberships: [{ organization: { id: "org-1", name: "Northwind" }, role_key: "org_owner", role_name: "Owner" }] });
    if (url.includes("/organizations/current")) return Response.json({ id: "org-1", name: "Northwind", slug: "northwind", created_at: "2026-01-01T00:00:00Z" });
    if (url.includes("/members")) return Response.json(members);
    if (url.includes("/workspaces") || url.includes("/projects")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/audit-events")) return Response.json({ items: [] });
    return Response.json([]);
  });
  const view = render(<Providers><Settings /></Providers>);
  expect((await screen.findByText(/You are the only owner/)).id).toBe("leave-sole-owner");
  const leave = screen.getByRole("button", { name: "Leave organization" }) as HTMLButtonElement;
  expect(leave.disabled).toBe(true);
  expect(leave.getAttribute("aria-describedby")).toBe("leave-sole-owner");
  view.unmount(); cleanup();
  members = [owner("me", "org_owner"), owner("other", "org_owner")];
  render(<Providers><Settings /></Providers>);
  await screen.findByText("2 people");
  expect((screen.getByRole("button", { name: "Leave organization" }) as HTMLButtonElement).disabled).toBe(false);
  expect(screen.queryByText(/You are the only owner/)).toBeNull();
  localStorage.clear();
});

it("shows the organization's facts in one profile card", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/organizations/current")) return Response.json({ id: "org-1", name: "Northwind", slug: "northwind", created_at: "2026-01-01T00:00:00Z" });
    if (url.includes("/workspaces") || url.includes("/projects")) return Response.json({ items: [], next_cursor: null, total: 2 });
    if (url.includes("/audit-events")) return Response.json({ items: [] });
    return Response.json([]);
  });
  render(<Providers><Settings /></Providers>);
  const card = await screen.findByRole("region", { name: "About this organization" });
  expect(card.textContent).toContain("Northwind");
  expect(card.textContent).toContain("Organization ID");
  expect(screen.queryByRole("heading", { name: "About this organization" })).toBeNull();
});
