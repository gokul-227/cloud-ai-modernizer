import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BRAND } from "@/components/Brand";
import { api } from "@/lib/api";
import { useAuthMode } from "@/lib/hooks";
import Login from "./page";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/login/",
}));
vi.mock("@/lib/hooks", () => ({ useAuthMode: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("brands development sign-in and keeps the optional name and invitation guidance", () => {
  vi.mocked(useAuthMode).mockReturnValue("dev");
  render(<Login />);
  expect(screen.getByRole("heading", { name: BRAND })).toBeTruthy();
  expect(screen.getByLabelText("Name (optional)").hasAttribute("required")).toBe(false);
  expect(screen.queryByLabelText("Demo passcode")).toBeNull();
  expect(screen.getByText(/open the invite link again/i)).toBeTruthy();
});

it("requires a masked passcode for the demo and allows retry after an error", async () => {
  vi.mocked(useAuthMode).mockReturnValue("demo");
  vi.mocked(api).mockRejectedValueOnce(new Error("Please try again."));
  render(<Login />);
  const passcode = screen.getByLabelText("Demo passcode");
  expect(passcode.getAttribute("type")).toBe("password");
  expect(passcode.hasAttribute("required")).toBe(true);
  fireEvent.submit(passcode.closest("form")!);
  expect(screen.getByRole("button", { name: "Signing in…" }).hasAttribute("disabled")).toBe(true);
  expect((await screen.findByRole("alert")).textContent).toContain("Please try again.");
  expect(screen.getByRole("button", { name: "Continue" }).hasAttribute("disabled")).toBe(false);
  expect(replace).not.toHaveBeenCalled();
});

it("explains unavailable single sign-on without showing a local form", () => {
  vi.mocked(useAuthMode).mockReturnValue("workos");
  render(<Login />);
  expect(screen.getByText(/Single sign-on is not configured/)).toBeTruthy();
  expect(screen.queryByLabelText("Work email")).toBeNull();
});
