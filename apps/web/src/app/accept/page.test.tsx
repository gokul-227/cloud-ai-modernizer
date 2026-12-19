import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { session } from "@/lib/api";
import AcceptPage from "./page";

const params = new URLSearchParams();
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => params }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  params.delete("token");
});

function renderInvite() {
  render(<QueryClientProvider client={new QueryClient()}><AcceptPage /></QueryClientProvider>);
}

it("explains an incomplete link and prevents submission", () => {
  vi.spyOn(session, "token").mockReturnValue(crypto.randomUUID());
  renderInvite();
  expect(screen.getByRole("alert").textContent).toContain("incomplete");
  expect(screen.getByRole("button", { name: "Accept invitation" }).hasAttribute("disabled")).toBe(true);
});

it("keeps invitation details out of the sign-in link and page text", () => {
  vi.spyOn(session, "token").mockReturnValue(null);
  const value = crypto.randomUUID();
  params.set("token", value);
  renderInvite();
  expect(screen.getAllByRole("link", { name: "Sign in" }).some((link) => link.getAttribute("href") === "/login/")).toBe(true);
  expect(document.body.textContent).not.toContain(value);
  expect(screen.getByText(/open the invitation link again/)).toBeTruthy();
});
