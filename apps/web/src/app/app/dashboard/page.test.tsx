import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Dashboard from "./page";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("links from empty activity and workspace panels to useful next steps", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/integrations") || url.includes("/members")) return Response.json([]);
    if (url.includes("/audit-events")) return Response.json({ items: [] });
    if (url.includes("/review-capabilities")) return Response.json({ trial_exhausted: false, has_org_provider: false, platform_fallback: false, ai_providers: [] });
    return Response.json({ items: [], next_cursor: null });
  });
  render(<Providers><Dashboard /></Providers>);
  expect(await screen.findByText("Create a workspace to group projects")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Create a workspace" }).getAttribute("href")).toBe("/app/workspaces");
  expect(await screen.findByText("No recent activity")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Explore projects" }).getAttribute("href")).toBe("/app/projects");
});
