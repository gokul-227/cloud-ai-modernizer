import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import PricingPage from "@/app/pricing/page";
import { ALL_FAQ_ITEMS } from "@/lib/faq";

afterEach(cleanup);

// Owner decision OD-1 (2026-12-25): the trial is counted per person.
const TRIAL = "The free trial includes 3 AI-assisted reviews per person. After that, add your own AI provider key; static analysis stays free.";

it("states the per-person trial on the pricing page and in the FAQ", () => {
  render(<PricingPage />);
  expect(screen.getAllByText(TRIAL).length).toBeGreaterThan(0);
  expect(ALL_FAQ_ITEMS.some((item) => item.answer.includes(TRIAL))).toBe(true);
  expect(ALL_FAQ_ITEMS.some((item) => /per organization/i.test(item.answer) && /trial/i.test(item.answer))).toBe(false);
});
