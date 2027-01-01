import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import { session } from "@/lib/api";
import { InviteTeam } from "@/components/InviteTeam";
import Members from "./page";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

const roles = [
  { key: "developer", name: "Developer", permissions: ["members:read"], builtin: true },
  { key: "custom_manager", name: "Manager", permissions: ["members:read", "members:manage"], builtin: false },
  { key: "org_owner", name: "Owner", permissions: ["members:read", "members:manage", "org:delete"], builtin: true },
];
function account(role_key = "custom_manager") {
  session.setOrg("team");
  session.setToken(crypto.randomUUID());
  return { memberships: [{ organization: { id: "team" }, role_key }] };
}

it("shows inline feedback and does not send an invalid invitation", async () => {
  const me = account();
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/invitations")) return Response.json({ items: [], next_cursor: null });
    if (url.endsWith("/me")) return Response.json(me);
    if (url.includes("/roles")) return Response.json(roles);
    return Response.json([]);
  });
  render(<Providers><Members /></Providers>);
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "bad-address" } });
  fireEvent.submit(screen.getByRole("button", { name: "Create invitation" }).closest("form")!);
  expect((await screen.findByRole("alert")).textContent).toContain("Enter a valid email address.");
  expect(fetcher.mock.calls.some(([input, init]) => String(input).includes("/api/v1/invitations") && init?.method === "POST")).toBe(false);
});

it("offers managers a scoped copyable link and paginated acceptance history", async () => {
  const me = account();
  const token = crypto.randomUUID();
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const entry = { id: "i", email: "person@example.org", role_key: "developer", expires_at: new Date(Date.now() + 600000).toISOString() };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/me")) return Response.json(me);
    if (url.endsWith("/roles")) return Response.json(roles);
    if (url.endsWith("/invitations?cursor=more")) return Response.json({ items: [{ ...entry, accepted_at: new Date().toISOString() }] });
    if (url.endsWith("/invitations")) {
      if (init?.method === "POST") return Response.json({ ...entry, accept_token: token, emailed: true });
      return Response.json({ items: [{ ...entry, id: "expired", expires_at: "2000-01-01" }], next_cursor: "more" });
    }
    return Response.json([]);
  });
  render(<Providers><InviteTeam review /><Members /></Providers>);
  expect((await screen.findByRole("link", { name: "Invite a teammate" })).getAttribute("href")).toMatch(/members\/?#invite/);
  expect(screen.queryByRole("radio", { name: /Owner/ })).toBeNull();
  expect(screen.getByRole("radio", { name: /Developer/ })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: entry.email } });
  fireEvent.click(screen.getByRole("button", { name: "Create invitation" }));
  fireEvent.click(await screen.findByText("Copy invitation link"));
  expect(screen.getByText(/queued for email/i)).toBeTruthy();
  await screen.findByText("Invitation link copied.");
  expect(writeText).toHaveBeenCalledWith(location.origin + "/accept/#token=" + token);
  expect(screen.queryByText("Revoke")).toBeNull();
  fireEvent.click(screen.getByText("Load older invitations"));
  await screen.findByText("Accepted invitations (1)");
  expect(screen.queryByText("Copy invitation link")).toBeNull();
});

it("hides invitation actions from a member without manage access", async () => {
  const me = account("developer");
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/me")) return Response.json(me);
    if (url.endsWith("/roles")) return Response.json(roles);
    if (url.endsWith("/invitations")) return Response.json({ items: [] });
    return Response.json([]);
  });
  render(<Providers><InviteTeam /><Members /></Providers>);
  await screen.findByText("Manager");
  expect(screen.queryByText("Create invitation")).toBeNull();
  expect(screen.queryByText("Invite a teammate")).toBeNull();
});

it("does not create an invitation for another tab’s selected organization", async () => {
  const me = account();
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/me")) return Response.json(me);
    if (url.endsWith("/roles")) return Response.json(roles);
    if (url.endsWith("/invitations")) return Response.json({ items: [] });
    return Response.json([]);
  });
  render(<Providers><Members /></Providers>);
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "person@example.org" } });
  session.setOrg("other");
  fireEvent.click(screen.getByRole("button", { name: "Create invitation" }));
  await screen.findByText(/organization changed/);
  expect(request.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});

it("retires the one-time link and pending count at expiry without a refresh", async () => {
  vi.useFakeTimers();
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["me"], account());
  client.setQueryData(["roles"], roles);
  client.setQueryData(["members"], []);
  const entry = { id: "i", email: "person@example.org", role_key: "developer", expires_at: new Date(Date.now() + 5000).toISOString() };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/me")) return Response.json(account());
    if (url.endsWith("/invitations")) return Response.json(init?.method === "POST"
      ? { ...entry, accept_token: crypto.randomUUID() }
      : { items: [entry], next_cursor: null });
    return Response.json([]);
  });
  render(<QueryClientProvider client={client}><Members /></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: entry.email } });
  fireEvent.click(screen.getByRole("button", { name: "Create invitation" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(screen.getByText("Copy invitation link")).toBeTruthy();
  expect(screen.getByText("1 pending")).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(4900); });
  expect(screen.queryByText("Copy invitation link")).toBeNull();
  expect(screen.getByText("0 pending")).toBeTruthy();
  expect(screen.queryByText("Revoke")).toBeNull();
  client.clear();
});

it("shows long member lists in steps and counts invitations that are not loaded", async () => {
  const me = account("developer");
  const people = Array.from({ length: 70 }, (_, n) => ({ user_id: `u${n}`, email: `person${n}@example.org`, display_name: `Person ${n}`, role_key: "developer", joined_at: "2026-01-01T00:00:00Z" }));
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith("/me")) return Response.json(me);
    if (url.endsWith("/roles")) return Response.json(roles);
    if (url.endsWith("/members")) return Response.json(people);
    if (url.includes("status=pending")) return Response.json({ items: [], next_cursor: null, total: 61 });
    if (url.includes("status=accepted")) return Response.json({ items: [], next_cursor: null, total: 17 });
    if (url.includes("/invitations")) return Response.json({ items: [], next_cursor: "more", total: 90 });
    return Response.json([]);
  });
  render(<Providers><Members /></Providers>);
  expect(await screen.findByText("Showing 50 of 70")).toBeTruthy();
  expect(screen.getByText("70 members")).toBeTruthy();
  expect((await screen.findAllByText(/^developer$/i)).some(el => el.className.includes("whitespace-normal"))).toBe(true);
  expect(await screen.findByText("61 pending")).toBeTruthy();
  expect(await screen.findByText("Accepted invitations (17)")).toBeTruthy();
  expect(screen.queryByText("Person 69")).toBeNull();
  fireEvent.change(screen.getByLabelText("Search members"), { target: { value: "person69@" } });
  expect(await screen.findByText("Person 69")).toBeTruthy();
});

it("says who got which role and undoes the change", async () => {
  const me = account();
  const bodies: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/me")) return Response.json({ ...me, id: "me" });
    if (url.endsWith("/roles")) return Response.json(roles);
    if (url.includes("/invitations")) return Response.json({ items: [], next_cursor: null });
    if (url.endsWith("/members/u2") && init?.method === "PATCH") { bodies.push(JSON.parse(String(init.body))); return Response.json({}); }
    if (url.endsWith("/members")) return Response.json([{ user_id: "u2", email: "sam@example.org", display_name: "Sam", role_key: "developer", joined_at: "2027-01-01T00:00:00Z" }]);
    return Response.json([]);
  });
  render(<Providers><Members /></Providers>);
  fireEvent.change(await screen.findByLabelText("Role for sam@example.org"), { target: { value: "custom_manager" } });
  expect((await screen.findByRole("status", {}, { timeout: 2000 })).textContent).toContain("Sam is now Manager.");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await vi.waitFor(() => expect(bodies).toEqual([{ role_key: "custom_manager" }, { role_key: "developer" }]));
});
