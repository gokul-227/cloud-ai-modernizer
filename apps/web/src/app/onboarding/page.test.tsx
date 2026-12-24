import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as client from "@/lib/api";
import { session } from "@/lib/api";
import Onboarding from "./page";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/onboarding/" }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

it("keeps the workspace and displays the server error when creation fails", async () => {
  vi.spyOn(session, "token").mockReturnValue(crypto.randomUUID());
  const request = vi.spyOn(client, "api").mockRejectedValue(new Error("Name unavailable"));
  render(<QueryClientProvider client={new QueryClient()}><Onboarding /></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText(/Organization name/), { target: { value: "Team" } });
  fireEvent.click(screen.getByRole("button", { name: "Create organization" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Name unavailable");
  expect(screen.getByDisplayValue("Default")).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
});

it("creates only the first workspace and offers a provider or the project wizard", async () => {
  const { default: FirstWorkspace } = await import("./first/page");
  const request = vi.spyOn(client, "api").mockResolvedValue({});
  session.setOrg("new-team");
  render(<FirstWorkspace />);
  fireEvent.change(screen.getByLabelText(/Workspace name/), { target: { value: "Team" } });
  fireEvent.click(screen.getByText("Continue"));
  expect((await screen.findByText("Settings → AI provider")).getAttribute("href")).toContain("/app/settings/ai-provider");
  expect(screen.getByText(/Skip — try/).getAttribute("href")).toContain("/app/get-started");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][1]?.expectedOrg).toBe("new-team");
  expect(request.mock.calls[0][0]).toBe("/api/v1/workspaces");
});

it("reuses the created organization when workspace setup needs a retry", async () => {
  vi.spyOn(session, "token").mockReturnValue(crypto.randomUUID());
  const request = vi.spyOn(client, "api").mockResolvedValueOnce({ id: "existing" })
    .mockRejectedValueOnce(new Error("Workspace unavailable")).mockResolvedValueOnce({});
  render(<QueryClientProvider client={new QueryClient()}><Onboarding /></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText(/Organization name/), { target: { value: "Team" } });
  fireEvent.click(screen.getByRole("button", { name: "Create organization" }));
  await screen.findByRole("alert");
  expect(screen.getByLabelText(/Organization name/).matches(":disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Finish workspace setup" }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/app/get-started/"));
  expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/v1/organizations", "/api/v1/workspaces", "/api/v1/workspaces"]);
  expect(request.mock.calls.slice(1).map(([, opts]) => opts?.expectedOrg)).toEqual(["existing", "existing"]);
  expect(session.org()).toBe("existing");
  session.setOrg(null);
});

it("links the account page so people without a team can export or delete their data", () => {
  vi.spyOn(session, "token").mockReturnValue(crypto.randomUUID());
  render(<QueryClientProvider client={new QueryClient()}><Onboarding /></QueryClientProvider>);
  expect(screen.getByRole("link", { name: "download your data or delete your account" }).getAttribute("href")).toMatch(/^\/app\/settings\/account\/?$/);
});
