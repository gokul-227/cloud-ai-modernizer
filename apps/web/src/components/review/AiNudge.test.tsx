import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AiNudge } from "./AiNudge";
import { CoveragePanel } from "./CoveragePanel";

const membership = vi.hoisted(() => ({ role_key: "org_owner", role_name: "Organization Owner" }));
vi.mock("@/lib/hooks", async (orig) => ({ ...await orig<object>(), useCurrentMembership: () => ({ membership }) }));
afterEach(() => { cleanup(); membership.role_key = "org_owner"; });

it("gives an owner one direct action instead of telling them to ask an admin", () => {
  render(<AiNudge reason="No AI provider is set up for this organization yet." />);
  expect(screen.getByRole("link", { name: "Add an AI provider" }).getAttribute("href")).toMatch(/\/app\/settings\/ai-provider\/?$/);
  expect(screen.queryByText(/ask an owner/i)).toBeNull();
});

it("tells a member who to ask and shows no link they cannot use", () => {
  membership.role_key = "org_member";
  render(<AiNudge reason="No AI provider is set up for this organization yet." />);
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText(/ask an owner or admin/i)).toBeTruthy();
});

it("shows a provider failure as a failure, with a check action", () => {
  render(<AiNudge reason="The AI provider did not answer. Check the key and model in Settings. Details: timeout" />);
  expect(screen.getByText(/did not finish/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Check AI provider" })).toBeTruthy();
});

it("says a reason shared by every AI step once, not on each row", () => {
  const reason = "No AI provider is set up for this organization yet.";
  render(<CoveragePanel coverage={{ ai: { used: false, reason } } as never} />);
  expect(screen.getAllByText(reason)).toHaveLength(1);
  expect(screen.getAllByText("Not run")).toHaveLength(3);
});
