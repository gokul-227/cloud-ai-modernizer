import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { session } from "@/lib/api";
import AppLayout from "./layout";
import SelectOrganization from "../select/page";

const router = { replace: vi.fn(), push: vi.fn() };
const nav = vi.hoisted(() => ({ pathname: "/app/dashboard/" }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => nav.pathname }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  nav.pathname = "/app/dashboard/";
});

function openPage(status: number, select = false) {
  session.setOrg("team");
  session.setToken(crypto.randomUUID());
  let fails = true;
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    if (String(input).endsWith("/config")) return Response.json({ mode: "workos" });
    if (fails) {
      fails = false;
      return Response.json({ title: "Unable to load account" }, { status });
    }
    return Response.json({
      display_name: "Tester", email: "tester@example.org",
      memberships: [{ organization: { id: "team", name: "Team" }, role_name: "Member" }],
    });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>
    {select ? <SelectOrganization /> : <AppLayout>Private workspace</AppLayout>}
  </QueryClientProvider>);
}

it.each([true, false])("preserves the session and retries a temporary account failure (selector %s)", async select => {
  openPage(503, select);
  const original = session.token();
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByText(select ? "Team" : "Private workspace");
  expect(session.token()).toBe(original);
  expect(session.org()).toBe("team");
  expect(router.replace).not.toHaveBeenCalled();
});

it.each([true, false])("returns expired sessions to sign-in (selector %s)", async select => {
  openPage(401, select);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login/"));
  expect(session.token()).toBeNull();
  expect(session.org()).toBeNull();
  expect(screen.queryByText("Private workspace")).toBeNull();
});

it("hides stale cached content after a cross-tab organization change", async () => {
  openPage(503);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByText("Private workspace");
  session.setOrg("other");
  fireEvent(window, new StorageEvent("storage", { key: "acf.org", newValue: "other" }));
  expect(screen.queryByText("Private workspace")).toBeNull();
  expect(screen.getByText("Reload workspace")).toBeTruthy();
});

it("explains a suspended organization once, in place of the page", async () => {
  session.setOrg("team");
  session.setToken(crypto.randomUUID());
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => String(input).includes("/access/effective")
    ? Response.json({ code: "suspended", title: "Organization suspended", detail: "Organization suspended. Contact support for help." }, { status: 403 })
    : Response.json({
      display_name: "Tester", email: "tester@example.org",
      memberships: [{ organization: { id: "team", name: "Team" }, role_name: "Member" }],
    }));
  render(<QueryClientProvider client={new QueryClient()}><AppLayout>Private workspace</AppLayout></QueryClientProvider>);
  expect(await screen.findByRole("heading", { name: "Team is suspended" })).toBeTruthy();
  expect(screen.queryByText("Private workspace")).toBeNull();
  expect(screen.getByText("Contact support").getAttribute("href")).toContain("mailto:");
});

it("searches every project on the server", async () => {
  session.setOrg("team");
  session.setToken(crypto.randomUUID());
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/projects")) return Response.json({ items: [{ id: "p", name: "Ledger" }], next_cursor: "n", total: 9 });
    if (url.includes("/access/effective")) return Response.json({ organization: [], workspaces: {}, projects: {} });
    return Response.json({ display_name: "Tester", email: "tester@example.org", memberships: [{ organization: { id: "team", name: "Team" }, role_name: "Member" }] });
  });
  render(<QueryClientProvider client={new QueryClient()}><AppLayout>Private workspace</AppLayout></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Search AI Software Modernizer: pages and projects" }));
  fireEvent.change(screen.getByLabelText("Page or project name"), { target: { value: "ledger" } });
  expect((await screen.findByRole("link", { name: "Ledger" })).getAttribute("href")).toContain("id=p");
  expect(screen.getByText(/1 of 9 matching projects/)).toBeTruthy();
  expect(fetcher.mock.calls.filter(([url]) => String(url).includes("/projects")).map(([url]) => String(url)).every(url => url.includes("q=ledger"))).toBe(true);
});

const member = (display_name = "Tester", memberships = [{ organization: { id: "team", name: "Team" }, role_name: "Member" }]) =>
  ({ display_name, email: "tester@example.org", memberships });

function openWith(answer: (url: string) => Response | undefined, org: string | null = "team") {
  session.setOrg(org);
  session.setToken(crypto.randomUUID());
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => answer(String(input)) ?? Response.json(member()));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AppLayout>Private workspace</AppLayout></QueryClientProvider>);
}
const orgSuspended = (url: string) => url.includes("/access/effective")
  ? Response.json({ code: "suspended", title: "Organization suspended", detail: "Organization suspended. Contact support for help." }, { status: 403 })
  : undefined;

it("links the account page from the suspension notice and still opens it there", async () => {
  openWith(orgSuspended);
  await screen.findByRole("heading", { name: "Team is suspended" });
  expect(screen.getByRole("link", { name: "download your data or delete your account" }).getAttribute("href")).toMatch(/^\/app\/settings\/account\/?$/);
  cleanup();
  nav.pathname = "/app/settings/account/";
  openWith(orgSuspended);
  expect(await screen.findByText("Private workspace")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Team is suspended" })).toBeNull();
});

it("opens the account page for a person with no organization instead of sending them to setup", async () => {
  nav.pathname = "/app/settings/account";
  openWith(url => url.endsWith("/api/v1/me") ? Response.json(member("Tester", [])) : undefined, null);
  expect(await screen.findByText("Private workspace")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Set up an organization" }).getAttribute("href")).toMatch(/^\/onboarding\/?$/);
  expect(router.replace).not.toHaveBeenCalled();
});

it("still sends a person with no organization to setup from other pages", async () => {
  openWith(url => url.endsWith("/api/v1/me") ? Response.json(member("Tester", [])) : undefined, null);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/onboarding/"));
});

it("tells a suspended person that self-service is unavailable and how to reach us", async () => {
  nav.pathname = "/app/settings/account/";
  openWith(() => Response.json({ code: "suspended", title: "User account suspended", detail: "User account suspended. Contact support for help." }, { status: 403 }));
  expect(await screen.findByRole("heading", { name: "Your account is suspended" })).toBeTruthy();
  expect(screen.getByText(/cannot download your data or delete your account yourself/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "contact@ai-software-modernizer.com" }).getAttribute("href")).toBe("mailto:contact@ai-software-modernizer.com");
  expect(screen.queryByText("Private workspace")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login/"));
  expect(session.token()).toBeNull();
});

it("lets keyboard and screen-reader users open search at every width", async () => {
  openWith(() => undefined);
  await screen.findByText("Private workspace");
  const trigger = screen.getByRole("button", { name: "Search AI Software Modernizer: pages and projects" });
  expect(trigger.getAttribute("aria-hidden")).toBeNull();
  expect(trigger.tabIndex).not.toBe(-1);
  expect(trigger.className).not.toMatch(/(^|\s)(hidden|md:hidden)(\s|$)/);
  fireEvent.click(trigger);
  expect(screen.getByLabelText("Page or project name")).toBeTruthy();
});

it("names the account button by email when the display name is empty", async () => {
  openWith(url => url.endsWith("/api/v1/me") ? Response.json(member("")) : undefined);
  await screen.findByText("Private workspace");
  expect(screen.getByRole("button", { name: "Account, tester@example.org, Member" })).toBeTruthy();
});

it("keeps projects and integrations accessible from home shortcuts", async () => {
  nav.pathname = "/app/dashboard/";
  openWith(() => undefined);
  await screen.findByText("Private workspace");
  expect(screen.getByText("Your shortcuts")).toBeTruthy();
  fireEvent.click(screen.getByText("See more"));
  expect(screen.getByRole("link", { name: "Integrations" }).closest("a")?.getAttribute("href")).toMatch(/^\/app\/integrations\/?$/);
});
