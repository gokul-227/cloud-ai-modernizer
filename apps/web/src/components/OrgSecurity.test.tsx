import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { OrgSecurity } from "./OrgSecurity";

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const mount = (canManage = true) => render(<QueryClientProvider client={new QueryClient()}><OrgSecurity canManage={canManage} /></QueryClientProvider>);

it("is labelled needs setup and cannot be switched on without service support", async () => {
  vi.mocked(api).mockResolvedValue({ require_mfa: false, available: false, session_has_mfa: false });
  mount();
  expect(await screen.findByText("Needs setup")).toBeTruthy();
  expect((screen.getByRole("switch") as HTMLInputElement).disabled).toBe(true);
});

it("turns the requirement on from a multi-factor session", async () => {
  vi.mocked(api).mockImplementation(async (_p: string, o?: { method?: string }) =>
    o?.method === "PUT" ? { require_mfa: true, available: true, session_has_mfa: true } : { require_mfa: false, available: true, session_has_mfa: true });
  mount();
  const toggle = await screen.findByRole("switch") as HTMLInputElement;
  expect(toggle.disabled).toBe(false);
  fireEvent.click(toggle);
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/organizations/current/security", { method: "PUT", body: { require_mfa: true } }));
  expect(await screen.findByText(/are asked to sign in again/)).toBeTruthy();
});

it("guards against self-lockout and read-only members", async () => {
  vi.mocked(api).mockResolvedValue({ require_mfa: false, available: true, session_has_mfa: false });
  mount(false);
  expect(await screen.findByText(/Sign in with your second factor first/)).toBeTruthy();
  expect((screen.getByRole("switch") as HTMLInputElement).disabled).toBe(true);
  expect(screen.getByText(/Owners, admins and security engineers/)).toBeTruthy();
});
