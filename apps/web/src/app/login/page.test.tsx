import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

it("offers only the OAuth providers the server enables", async () => {
  vi.mocked(useAuthMode).mockReturnValue("workos");
  vi.mocked(api).mockResolvedValueOnce({ providers: ["github"] });
  render(<Login />);
  expect(await screen.findByRole("button", { name: "Continue with GitHub" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  expect(screen.getByText("or use your email")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Create new account" }).closest("form"))
    .toBe(screen.getByText("Send code").closest("form"));
});

it("offers email codes with six code boxes without local credentials", async () => {
  vi.mocked(useAuthMode).mockReturnValue("workos");
  vi.mocked(api).mockResolvedValueOnce({ providers: [] });
  vi.mocked(api).mockResolvedValueOnce(undefined);
  render(<Login />);
  expect(screen.queryByRole("button", { name: /Continue with/ })).toBeNull();
  expect(screen.queryByLabelText("Work email")).toBeNull();
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "test@example.org" } });
  fireEvent.click(screen.getByText("Send code"));
  const boxes = await screen.findAllByLabelText(/Digit /);
  expect(boxes).toHaveLength(6);
  fireEvent.paste(boxes[0], { clipboardData: { getData: () => "1".repeat(7) } });
  expect((boxes[0] as HTMLInputElement).value).toBe("");
  expect(screen.getByText(/Resend in/).hasAttribute("disabled")).toBe(true);
  vi.mocked(api).mockRejectedValueOnce(new Error("Please try again."));
  fireEvent.paste(boxes[0], { clipboardData: { getData: () => "123 456" } });
  fireEvent.click(screen.getByText("Verify code"));
  expect((await screen.findByRole("alert")).textContent).toContain("Please try again.");
  expect(api).toHaveBeenLastCalledWith("/api/v1/auth/workos/magic-auth/verify",
    { org: false, body: { email: "test@example.org", code: "123456" } });
  fireEvent.click(screen.getByText("Change email"));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Email")));
  expect((document.activeElement as HTMLInputElement).value).toBe("test@example.org");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("rejects an OAuth redirect without matching browser state and clears the URL", async () => {
  vi.mocked(useAuthMode).mockReturnValue("workos");
  vi.mocked(api).mockResolvedValue({ providers: [] });
  history.replaceState(null, "", "/login/?code=test&state=unknown");
  render(<Login />);
  expect((await screen.findByRole("alert")).textContent).toContain("Sign-in was interrupted");
  expect(location.search).toBe("");
  expect(api).not.toHaveBeenCalledWith("/api/v1/auth/workos/callback", expect.anything());
});

it("orders enabled sign-in options before email", async () => {
  vi.mocked(useAuthMode).mockReturnValue("workos");
  vi.mocked(api).mockResolvedValueOnce({ providers: ["github", "google", "microsoft"] });
  render(<Login />);
  const buttons = await screen.findAllByRole("button", { name: /^Continue with/ });
  expect(buttons.map(b => b.textContent)).toEqual(["Continue with Google", "Continue with Microsoft", "Continue with GitHub"]);
  for (const button of buttons) {
    expect(button.querySelector("svg")).toBeTruthy();
    expect(button.compareDocumentPosition(screen.getByLabelText("Email")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
});

it.each([["access_denied", "cancelled"], ["server_error", "failed"]])("explains %s without exchanging a code", async (error, message) => {
  vi.mocked(useAuthMode).mockReturnValue("workos");
  vi.mocked(api).mockResolvedValue({ providers: [] });
  history.replaceState(null, "", "/login/?error=" + error);
  render(<Login />);
  expect((await screen.findByRole("alert")).textContent).toContain(message);
  expect(location.search).toBe("");
  expect(api).not.toHaveBeenCalledWith("/api/v1/auth/workos/callback", expect.anything());
});

it("shows button-shaped placeholders instead of a loading sentence while choices load", () => {
  vi.mocked(useAuthMode).mockReturnValue(undefined);
  render(<Login />);
  expect(screen.getByRole("status", { name: "Loading sign-in options" })).toBeTruthy();
  expect(screen.queryByText(/Loading sign-in options…/)).toBeNull();
});

it("shows remembered sign-in choices at once and keeps the email field ready", async () => {
  localStorage.setItem("acf.auth-providers", "google,github");
  vi.mocked(useAuthMode).mockReturnValue("workos");
  vi.mocked(api).mockReturnValue(new Promise(() => {}));
  render(<Login />);
  expect(screen.getByLabelText("Email")).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Continue with Google" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Continue with GitHub" })).toBeTruthy();
  localStorage.clear();
});
