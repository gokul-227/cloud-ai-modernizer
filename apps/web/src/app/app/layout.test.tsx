import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { session } from "@/lib/api";
import AppLayout from "./layout";
import SelectOrganization from "../select/page";

const router = { replace: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/app/dashboard/" }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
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
  fireEvent.click(await screen.findByRole("button", { name: "Search pages and projects" }));
  fireEvent.change(screen.getByLabelText("Page or project name"), { target: { value: "ledger" } });
  expect((await screen.findByRole("link", { name: "Ledger" })).getAttribute("href")).toContain("id=p");
  expect(screen.getByText(/1 of 9 matching projects/)).toBeTruthy();
  expect(fetcher.mock.calls.filter(([url]) => String(url).includes("/projects")).map(([url]) => String(url)).every(url => url.includes("q=ledger"))).toBe(true);
});
