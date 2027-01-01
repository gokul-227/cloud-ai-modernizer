import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { session } from "@/lib/api";
import SelectOrganization from "./page";

const router = { replace: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/select/" }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("keeps the staff route available without memberships", () => {
  vi.spyOn(session, "token").mockReturnValue(crypto.randomUUID());
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["me"], { memberships: [], is_staff: true });
  render(<QueryClientProvider client={client}><SelectOrganization /></QueryClientProvider>);
  expect(screen.getByText(/You have no organizations/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Staff" }));
  expect(router.push).toHaveBeenCalledWith("/staff/");
  expect(router.replace).not.toHaveBeenCalled();
});

it("opens a sole membership when no organization is selected", async () => {
  vi.spyOn(session, "token").mockReturnValue(crypto.randomUUID());
  vi.spyOn(session, "org").mockReturnValue(null);
  const save = vi.spyOn(session, "setOrg").mockImplementation(() => {});
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["me"], { memberships: [{ organization: { id: "sole", name: "Team" } }] });
  render(<QueryClientProvider client={client}><SelectOrganization /></QueryClientProvider>);
  await vi.waitFor(() => expect(router.replace).toHaveBeenCalledWith("/app/dashboard/"));
  expect(save).toHaveBeenCalledWith("sole");
});
