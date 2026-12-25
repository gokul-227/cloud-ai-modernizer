import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import PlanPage, { type BillingPlans, type Entitlements } from "./page";

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));
const membership = vi.hoisted(() => ({ role_key: "org_owner", role_name: "Owner" }));
vi.mock("@/lib/hooks", async (orig) => ({ ...await orig<object>(), useCurrentMembership: () => ({ membership }) }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); membership.role_key = "org_owner"; });

const LIMITS = { trial_ai_reviews: 3, platform_explore_per_day: 50, max_upload_mb: 50, ai_providers: 3, projects: null, members: null, api_keys: null };
const OFF: Entitlements = { billing_enabled: false, plan: { key: "launch", name: "Launch" }, limits: LIMITS };
const PLANS: BillingPlans = {
  currency: "EUR", test_mode: true, configured: true, subscription: null,
  plans: [
    { key: "launch", name: "Launch", price_monthly: null, purchasable: false, limits: LIMITS },
    { key: "pro", name: "Pro", price_monthly: "10", purchasable: true, limits: LIMITS },
  ],
};
const mount = () => render(<QueryClientProvider client={new QueryClient()}><PlanPage /></QueryClientProvider>);

it("with billing off shows the free launch plan and never asks for prices", async () => {
  vi.mocked(api).mockResolvedValue(OFF);
  mount();
  expect(await screen.findByText("Launch plan")).toBeTruthy();
  expect(screen.getByText("Free during launch")).toBeTruthy();
  expect(screen.getAllByText("Unlimited")).toHaveLength(3);
  expect(screen.getByText("50 MB")).toBeTruthy();
  expect(screen.queryByText(/EUR|per month|Test mode/)).toBeNull();
  expect(vi.mocked(api).mock.calls.map((c) => c[0])).toEqual(["/api/v1/entitlements"]);
});

it("with billing on lets an owner start a test-mode checkout", async () => {
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  vi.mocked(api).mockImplementation(async (path: string) => {
    if (path === "/api/v1/entitlements") return { ...OFF, billing_enabled: true };
    if (path === "/api/v1/billing/plans") return PLANS;
    return { url: "https://checkout.stripe.test/c/1" };
  });
  mount();
  expect(await screen.findByText("Test mode: no real payments")).toBeTruthy();
  expect(await screen.findByText("Pro · 10 EUR per month")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Choose Pro" }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.stripe.test/c/1"));
  expect(vi.mocked(api)).toHaveBeenCalledWith("/api/v1/billing/checkout", expect.objectContaining({ method: "POST", body: { plan: "pro" } }));
  vi.unstubAllGlobals();
});

it("members see the plan but no billing controls", async () => {
  membership.role_key = "developer";
  vi.mocked(api).mockResolvedValue({ ...OFF, billing_enabled: true });
  mount();
  expect(await screen.findByText("Launch plan")).toBeTruthy();
  expect(screen.queryByText("Change plan")).toBeNull();
  expect(vi.mocked(api)).toHaveBeenCalledTimes(1);
});
