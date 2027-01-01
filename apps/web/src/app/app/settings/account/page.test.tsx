import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Providers } from "../../../providers";
import Account from "./page";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }), usePathname: () => "/app/settings/account/" }));

const me = {
  id: "user-1", email: "person@example.com", display_name: "Sam Example",
  memberships: [{ organization: { id: "org-1", name: "Northwind", slug: "northwind", created_at: "2026-01-01T00:00:00Z" }, role_key: "org_owner", role_name: "Owner" }],
};

beforeEach(() => { localStorage.setItem("acf.token", "token"); localStorage.setItem("acf.org", "org-1"); replace.mockReset(); });
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

function mockApi(onDelete: (body: unknown) => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/api/v1/me") && init?.method === "DELETE") return onDelete(JSON.parse(String(init.body)));
    if (url.endsWith("/api/v1/me/export")) {
      return new Response(JSON.stringify({ account: { email: me.email } }), {
        headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="ai-software-modernizer-my-data.json"' },
      });
    }
    if (url.endsWith("/api/v1/me")) return Response.json(me);
    return Response.json({});
  });
}

function openDelete() {
  fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
  return screen.getByRole("dialog");
}

it("shows the person's account, organizations and what deletion does", async () => {
  mockApi(() => new Response(null, { status: 204 }));
  render(<Providers><Account /></Providers>);
  expect(await screen.findByRole("heading", { name: "Your account" })).toBeTruthy();
  expect(screen.getAllByText("person@example.com").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Northwind").length).toBeGreaterThan(0);
  const audit = screen.getByText(/audit history/).textContent!;
  expect(audit).toContain("may still contain your email address (from invitations) and the IP addresses you used");
  expect(audit).not.toMatch(/only by an anonymous ID/);
  expect(screen.getByText(/anonymous placeholder/)).toBeTruthy();
});

it("downloads the export with the session and saves it under the server's file name", async () => {
  const fetcher = mockApi(() => new Response(null, { status: 204 }));
  URL.createObjectURL = vi.fn(() => "blob:export");
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(<Providers><Account /></Providers>);
  fireEvent.click(await screen.findByRole("button", { name: "Download my data" }));
  expect(await screen.findByText("Saved as ai-software-modernizer-my-data.json.")).toBeTruthy();
  const call = fetcher.mock.calls.find(([url]) => String(url).endsWith("/api/v1/me/export"))!;
  expect((call[1]?.headers as Record<string, string>).Authorization).toBe("Bearer token");
  expect(click).toHaveBeenCalledOnce();
});

it("needs DELETE typed, then deletes, signs out and lands on the home page", async () => {
  const bodies: unknown[] = [];
  const fetcher = mockApi((body) => { bodies.push(body); return new Response(null, { status: 204 }); });
  render(<Providers><Account /></Providers>);
  await screen.findByRole("heading", { name: "Your account" });
  const dialog = openDelete();
  const confirm = within(dialog).getByRole("button", { name: "Delete my account" }) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "delete" } });
  expect(confirm.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  expect(confirm.disabled).toBe(false);
  fireEvent.click(confirm);
  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  expect(bodies).toEqual([{ confirmation: "DELETE" }]);
  const del = fetcher.mock.calls.find(([, init]) => init?.method === "DELETE")!;
  expect((del[1]?.headers as Record<string, string>)["X-Organization-Id"]).toBeUndefined();
  expect(localStorage.getItem("acf.token")).toBeNull();
  expect(localStorage.getItem("acf.org")).toBeNull();
});

it("shows the server's reason when the person is the only owner", async () => {
  const detail = "You are the only owner of Northwind. Make someone else an owner or delete the organization first.";
  mockApi(() => Response.json({ code: "conflict", title: "Conflict", status: 409, detail }, { status: 409 }));
  render(<Providers><Account /></Providers>);
  await screen.findByRole("heading", { name: "Your account" });
  const dialog = openDelete();
  fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete my account" }));
  expect((await within(dialog).findByRole("alert")).textContent).toBe(detail);
  expect(replace).not.toHaveBeenCalled();
  expect(localStorage.getItem("acf.token")).toBe("token");
});

it("explains a rejected confirmation", async () => {
  mockApi(() => Response.json({ code: "confirmation_required", title: "Confirmation required", status: 422 }, { status: 422 }));
  render(<Providers><Account /></Providers>);
  await screen.findByRole("heading", { name: "Your account" });
  const dialog = openDelete();
  fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete my account" }));
  expect((await within(dialog).findByRole("alert")).textContent).toBe("Type DELETE in capital letters to confirm.");
});

it("says self-service is unavailable while the person's account is suspended", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({ code: "suspended", title: "User account suspended", detail: "User account suspended. Contact support for help." }, { status: 403 }));
  render(<Providers><Account /></Providers>);
  expect(await screen.findByRole("heading", { name: "Your account is suspended" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "contact@ai-software-modernizer.com" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Delete my account" })).toBeNull();
});

it("marks the danger zone with the danger text colour and no coloured card edge", async () => {
  mockApi(() => new Response(null, { status: 204 }));
  render(<Providers><Account /></Providers>);
  const heading = await screen.findByRole("heading", { name: "Delete my account" });
  expect(heading.className).toContain("text-danger-fg");
  expect(heading.closest("section")!.className).not.toContain("border-danger");
  expect(heading.closest("section")!.className).not.toMatch(/red-\d/);
});

it("shows why the sign-in provider stopped the deletion and keeps the person signed in", async () => {
  mockApi(() => Response.json({ code: "identity_provider_unavailable", title: "Sign-in provider unavailable",
    detail: "Your account was not deleted because the sign-in provider did not respond. Try again in a few minutes." }, { status: 502 }));
  render(<Providers><Account /></Providers>);
  await screen.findByRole("heading", { name: "Your account" });
  const dialog = openDelete();
  fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete my account" }));
  expect((await within(dialog).findByRole("alert")).textContent).toContain("sign-in provider did not respond");
  expect(localStorage.getItem("acf.token")).toBe("token");
  expect(replace).not.toHaveBeenCalled();
});

it("tells platform staff to close their staff role first and shows the server's refusal", async () => {
  const staffMe = { ...me, is_staff: true };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/api/v1/me") && init?.method === "DELETE") return Response.json({ code: "conflict", title: "Conflict",
      detail: "You are platform staff. Ask another staff owner to close your staff role in the staff console, then delete your account." }, { status: 409 });
    if (url.endsWith("/api/v1/me")) return Response.json(staffMe);
    return Response.json({});
  });
  render(<Providers><Account /></Providers>);
  expect(await screen.findByText(/You are platform staff: another staff owner/)).toBeTruthy();
  const dialog = openDelete();
  fireEvent.change(within(dialog).getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete my account" }));
  expect((await within(dialog).findByRole("alert")).textContent).toContain("close your staff role in the staff console");
});

it("saves the review-ready email preference and says when email is not set up", async () => {
  const bodies: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/api/v1/me/preferences")) {
      if (init?.method === "PUT") {
        bodies.push(JSON.parse(String(init.body)));
        return Response.json({ review_ready: true, email_available: false });
      }
      return Response.json({ review_ready: false, email_available: false });
    }
    if (url.endsWith("/api/v1/me")) return Response.json(me);
    return Response.json({});
  });
  render(<Providers><Account /></Providers>);
  const box = await screen.findByRole("switch", { name: /review in one of my organizations is ready/ });
  expect((box as HTMLInputElement).checked).toBe(false);
  expect(screen.getByText(/Email delivery is not set up yet/)).toBeTruthy();
  fireEvent.click(box);
  await vi.waitFor(() => expect(bodies).toEqual([{ review_ready: true }]));
  await vi.waitFor(() => expect((screen.getByRole("switch") as HTMLInputElement).checked).toBe(true));
  expect(await screen.findByText(/Saved\. You will get an email when a review is ready\./)).toBeTruthy();
});
