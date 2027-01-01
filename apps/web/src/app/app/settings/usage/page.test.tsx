import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import UsagePage, { type Usage } from "./page";

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));
const membership = vi.hoisted(() => ({ role_key: "org_admin", role_name: "Org admin" }));
vi.mock("@/lib/hooks", async (orig) => ({ ...await orig<object>(), useCurrentMembership: () => ({ membership }) }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); membership.role_key = "org_admin"; });

const DATA: Usage = {
  period: { start: "2026-12-01T00:00:00+00:00", end: "2027-01-01T00:00:00+00:00" },
  totals: { calls: 3, tokens_in: 3200, tokens_out: 600, platform_calls: 3 },
  by_stage: [
    { stage: "review", calls: 2, tokens_in: 3000, tokens_out: 400 },
    { stage: "cloud_options", calls: 1, tokens_in: 200, tokens_out: 200 },
  ],
  by_provider: [{ provider: "groq", model: "gpt-oss", platform: true, calls: 3, tokens_in: 3200, tokens_out: 600, estimated_calls: 1 }],
  trial: { limit: 3, used: 1, remaining: 2, applies: true },
};

const mount = () => render(<QueryClientProvider client={new QueryClient()}><UsagePage /></QueryClientProvider>);

it("shows totals by stage and provider and the trial left", async () => {
  vi.mocked(api).mockResolvedValue(DATA);
  mount();
  expect(await screen.findByText("Review summary and findings")).toBeTruthy();
  expect(screen.getByText("Cloud options")).toBeTruthy();
  expect(screen.getByText("3,200 / 600")).toBeTruthy();
  expect(screen.getByText("2 of 3")).toBeTruthy();
  expect(screen.getByText("Month").className).toContain("shrink-0"); // the label never breaks beside the picker
  expect(screen.getByText(/Platform AI \(trial\)/)).toBeTruthy();
  expect(screen.getByText(/1 estimated/)).toBeTruthy();
  expect(vi.mocked(api).mock.calls[0][0]).toMatch(/^\/api\/v1\/usage\?month=\d{4}-\d{2}$/);
});

it("says when no AI calls ran and when the trial does not apply", async () => {
  vi.mocked(api).mockResolvedValue({
    ...DATA, totals: { calls: 0, tokens_in: 0, tokens_out: 0, platform_calls: 0 }, by_stage: [], by_provider: [],
    trial: { limit: 3, used: 0, remaining: 3, applies: false },
  });
  mount();
  expect(await screen.findByText("No AI calls this month")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Start a review" }).getAttribute("href")).toMatch(/^\/app\/get-started\/?$/);
  expect(screen.getByRole("link", { name: "Add your AI key" }).getAttribute("href")).toMatch(/^\/app\/settings\/ai-provider\/?$/);
  expect(screen.getByText("Not used")).toBeTruthy();
  expect(screen.getByText(/uses its own AI provider/)).toBeTruthy();
});

it("shows a no-access state to members and never calls the API", async () => {
  membership.role_key = "developer";
  vi.mocked(api).mockResolvedValue([]);
  mount();
  expect(await screen.findByText("Usage is visible to owners and admins")).toBeTruthy();
  expect(api).not.toHaveBeenCalledWith(expect.stringContaining("/api/v1/usage"), expect.anything());
});
