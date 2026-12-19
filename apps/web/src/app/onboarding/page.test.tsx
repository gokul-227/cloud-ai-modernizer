import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as client from "@/lib/api";
import { session } from "@/lib/api";
import Onboarding from "./page";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/onboarding/" }));

afterEach(() => {
  cleanup();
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
  render(<FirstWorkspace />);
  fireEvent.change(screen.getByLabelText(/Workspace name/), { target: { value: "Team" } });
  fireEvent.click(screen.getByText("Continue"));
  expect((await screen.findByText("Settings → AI provider")).getAttribute("href")).toContain("/app/settings/ai-provider");
  expect(screen.getByText(/Skip — try/).getAttribute("href")).toContain("/app/get-started");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe("/api/v1/workspaces");
});
