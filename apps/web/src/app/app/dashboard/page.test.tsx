import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import { session } from "@/lib/api";
import Dashboard from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/app/dashboard/" }));

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

it("links from empty activity and workspace panels to useful next steps", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/integrations") || url.includes("/members")) return Response.json([]);
    if (url.includes("/audit-events")) return Response.json({ items: [] });
    if (url.includes("/review-capabilities")) return Response.json({ trial_exhausted: false, has_org_provider: false, platform_fallback: false, ai_providers: [] });
    return Response.json({ items: [], next_cursor: null });
  });
  render(<Providers><Dashboard /></Providers>);
  for (const [name, kind] of [["ZIP", "archive"], ["Git link", "git"], ["GitHub", "github"]]) {
    expect(screen.getByRole("link", { name }).getAttribute("href")).toContain(`?source=${kind}`);
  }
  expect(await screen.findByText("Create a workspace to group projects")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Create a workspace" }).getAttribute("href")).toBe("/app/workspaces");
  expect(await screen.findByText("No recent activity")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Explore projects" }).getAttribute("href")).toBe("/app/projects");
});

it.each([true, false])("keeps the invite prompt and checklist consistent for manager=%s", async manager => {
  session.setToken(crypto.randomUUID());
  session.setOrg("active");
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/me")) return Response.json({ id: "user", memberships: [{ role_key: "role", organization: { id: "active", name: "Team" } }] });
    if (url.endsWith("/roles")) return Response.json([{ key: "role", permissions: manager ? ["members:manage"] : ["members:read"] }]);
    if (url.endsWith("/review-capabilities")) return Response.json({ platform_fallback: false, ai_providers: [] });
    if (url.endsWith("/integrations") || url.endsWith("/members")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Dashboard /></Providers>);
  await screen.findByText("Your first steps");
  await screen.findByText(/Static checks are available/);
  // The checklist carries the invite step, so the banner stays hidden while it is shown.
  expect(screen.queryByText("Bring your team into the workspace")).toBeNull();
  expect(screen.queryByRole("link", { name: /Add (an|your) AI key/ })).toBeNull();
  const invites = screen.queryAllByRole("link", { name: "Invite a teammate" });
  expect(invites).toHaveLength(manager ? 1 : 0);
  for (const link of invites) expect(link.getAttribute("href")).toMatch(/members\/?#invite/);
});
