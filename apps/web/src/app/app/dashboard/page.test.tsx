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

const review = (over: Record<string, unknown>) => ({ id: "r1", project_id: "p1", project_name: "Orders", status: "completed", stage: null, product_stage: "early", target_cloud: "aws", created_at: "2027-01-01T10:00:00Z", finding_counts: {}, ...over });

it("shows a running review with the steps it has reached", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/reviews?latest")) return Response.json({ items: [review({ status: "running", stage: "dependency vulnerabilities" })], next_cursor: null });
    if (url.includes("/integrations") || url.includes("/members")) return Response.json([]);
    return Response.json({ items: [], next_cursor: null });
  });
  render(<Providers><Dashboard /></Providers>);
  const steps = await screen.findByRole("list", { name: "Review steps" });
  expect(steps.textContent).toContain("Loading sources");
  expect(steps.textContent).toContain("Static analysis");
  // Later optional steps are not promised before the review reaches them.
  expect(steps.textContent).not.toContain("Cloud inventory");
  const current = steps.querySelector("[aria-current=step]");
  expect(current?.textContent).toContain("Dependency vulnerabilities (in progress)");
});

it("lists open critical and high findings that have no one assigned", async () => {
  const finding = (id: string, severity: string, over: Record<string, unknown> = {}) => ({ id, review_id: "r1", severity, title: `Finding ${id}`, status: "open", assignee_id: null, rule_id: `rule.${id}`, ...over });
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/reviews?latest")) return Response.json({ items: [review({})], next_cursor: null });
    if (url.includes("/reviews/r1/findings")) return Response.json([
      finding("a", "high"), finding("b", "critical"), finding("c", "medium"),
      finding("d", "critical", { assignee_id: "u1" }), finding("e", "critical", { status: "fixed" }),
    ]);
    if (url.includes("/integrations") || url.includes("/members")) return Response.json([]);
    return Response.json({ items: [], next_cursor: null });
  });
  render(<Providers><Dashboard /></Providers>);
  expect(await screen.findByText(/2 critical or high findings need someone/)).toBeTruthy();
  const first = screen.getByRole("link", { name: /Finding b/ });
  expect(first.getAttribute("href")).toBe("/app/reviews/detail?id=r1&finding=b#findings");
  expect(screen.getByRole("link", { name: /Finding a/ })).toBeTruthy();
  for (const hidden of ["c", "d", "e"]) expect(screen.queryByRole("link", { name: new RegExp(`Finding ${hidden}`) })).toBeNull();
  expect(screen.getByRole("link", { name: "Open finding" }).getAttribute("href")).toBe("/app/reviews/detail?id=r1&finding=b#findings");
});

it("says once that the person just joined through an invitation, then not again", async () => {
  session.setToken(crypto.randomUUID());
  session.setOrg("active");
  sessionStorage.setItem("acf.joined", "active");
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/me")) return Response.json({ id: "user", memberships: [{ role_key: "role", role_name: "Developer", organization: { id: "active", name: "Team" } }] });
    if (url.endsWith("/roles")) return Response.json([{ key: "role", permissions: [] }]);
    if (url.endsWith("/review-capabilities")) return Response.json({ platform_fallback: false, ai_providers: [] });
    if (url.endsWith("/integrations") || url.endsWith("/members")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Dashboard /></Providers>);
  expect(await screen.findByText(/You joined Team as Developer/)).toBeTruthy();
  expect(sessionStorage.getItem("acf.joined")).toBeNull();
});

it("leads with what needs you today", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/reviews/summary")) return Response.json({ total: 3, completed: 3, findings: { critical: 1, high: 1 } });
    if (url.includes("/integrations") || url.includes("/members")) return Response.json([]);
    return Response.json({ items: [], next_cursor: null });
  });
  render(<Providers><Dashboard /></Providers>);
  expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeTruthy();
  expect(await screen.findByText("2 critical or high findings to fix first")).toBeTruthy();
});
