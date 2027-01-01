import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { GrowthView, type Growth } from "./growth";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const empty: Growth = {
  signups_daily: Array.from({ length: 30 }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, "0")}`, count: 0 })),
  signups_weekly: [{ week: "2026-12-21", count: 0 }],
  activation: { window_days: 90, signups: 0, activated: 0 },
  cohorts: [{ week: "2026-12-28", size: 0, d1: null, d7: null, d30: null }],
  funnel: { window_days: 30, visits: 0, signups: 0, activated: 0, returning: 0 },
  features: [], actions: [], integrations: [], sources: [], campaigns: [], referrers: [],
  support: { window_days: 30, requests: 0, by_channel: {} },
  subscriptions: { window_days: 90, started: 0, converted: 0, cancelled: 0 },
};

function show(data: Growth) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(data));
  render(<QueryClientProvider client={new QueryClient()}><GrowthView actor="a" /></QueryClientProvider>);
}

it("shows empty states, never invented numbers, when there is no data", async () => {
  show(empty);
  await screen.findByText("Funnel, last 30 days");
  expect(screen.getAllByText("No data yet").length).toBeGreaterThan(0);
  expect(screen.getAllByText("No sign-ups in this period.").length).toBe(2);
  expect(screen.getByText("No sign-ups in the last 12 weeks.")).toBeTruthy();
  expect(screen.getByText("No feature use recorded yet.")).toBeTruthy();
});

it("shows real counts, rates and not-yet cohorts", async () => {
  show({
    ...empty,
    signups_daily: empty.signups_daily.map((d, i) => ({ ...d, count: i === 29 ? 4 : 0 })),
    activation: { window_days: 90, signups: 4, activated: 1 },
    cohorts: [{ week: "2026-12-28", size: 4, d1: 2, d7: null, d30: null }],
    funnel: { window_days: 30, visits: 40, signups: 4, activated: 1, returning: 2 },
    features: [{ feature: "migration_plan", events: 9, people: 3 }],
    sources: [{ source: "newsletter", signups: 3 }],
  });
  await screen.findByText("Retention by sign-up week");
  expect(screen.getByText("25%")).toBeTruthy();
  expect(screen.getByText("2 (50%)")).toBeTruthy();
  expect(screen.getAllByText("Not yet")).toHaveLength(2);
  expect(screen.getByText("Migration plan")).toBeTruthy();
  expect(screen.getByText("newsletter")).toBeTruthy();
  expect(screen.getByRole("img", { name: /Sign-ups per day/ }).querySelector("[title='2026-12-30: 4']")).toBeTruthy();
});
