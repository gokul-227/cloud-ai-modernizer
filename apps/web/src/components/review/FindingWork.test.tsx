import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api, type Finding, type Member } from "@/lib/api";
import { FindingWork, FindingWorkBadges, today } from "./FindingWork";

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const F: Finding = {
  id: "f1", review_id: "r1", area: "security", severity: "high", title: "Secret", description: "", recommendation: "",
  rule_id: "x", origin: "analyzer", confidence: 1, effort: null, evidence: [], status: "open", status_reason: null,
  assignee_id: null, due_date: null,
};
const MEMBERS: Member[] = [
  { user_id: "u1", email: "ana@example.com", display_name: "Ana", role_key: "engineer", joined_at: "2026-12-01" },
  { user_id: "u2", email: "bo@example.com", display_name: "", role_key: "read_only", joined_at: "2026-12-01" },
];
const mount = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

it("assigns, sets a due date and posts a comment rendered as text", async () => {
  vi.mocked(api).mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
    if (path.endsWith("/comments") && !opts?.body) return [{ id: "c1", finding_id: "f1", author_id: "u1", author_name: "Ana", body: "<b>rotate</b>", created_at: "2026-12-25T10:00:00Z" }];
    return { ...F };
  });
  mount(<FindingWork f={F} members={MEMBERS} canTriage />);
  expect(await screen.findByText("<b>rotate</b>")).toBeTruthy(); // escaped, not markup
  const thread = screen.getByLabelText("Assignment and comments");
  expect(thread.className).not.toContain("rounded-md border"); // a divider, not a card inside the finding
  expect(screen.getByText("<b>rotate</b>").closest("li")?.textContent).toContain("Ana");
  expect(screen.getByRole("option", { name: "bo@example.com" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Assignee"), { target: { value: "u1" } });
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/findings/f1", { method: "PATCH", body: { assignee_id: "u1" } }));
  fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2027-01-31" } });
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/findings/f1", { method: "PATCH", body: { due_date: "2027-01-31" } }));
  fireEvent.change(screen.getByLabelText("Add a comment"), { target: { value: "  on it  " } });
  fireEvent.click(screen.getByRole("button", { name: "Comment" }));
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/findings/f1/comments", { body: { body: "on it" } }));
});

it("shows read-only members the assignment without controls", async () => {
  vi.mocked(api).mockResolvedValue([]);
  mount(<FindingWork f={{ ...F, assignee_id: "u1", due_date: "2027-01-31" }} members={MEMBERS} canTriage={false} />);
  expect(await screen.findByText("No comments yet.")).toBeTruthy();
  expect(screen.getByText("Assigned to Ana · due 2027-01-31")).toBeTruthy();
  expect(screen.queryByLabelText("Assignee")).toBeNull();
  expect(screen.queryByLabelText("Add a comment")).toBeNull();
});

it("badges say assigned to you and overdue only while open", () => {
  mount(<FindingWorkBadges f={{ ...F, assignee_id: "u1", due_date: "2000-01-01" }} members={MEMBERS} meId="u1" />);
  expect(screen.getByText("Assigned to you")).toBeTruthy();
  expect(screen.getByText(/Overdue/)).toBeTruthy();
  cleanup();
  mount(<FindingWorkBadges f={{ ...F, status: "fixed", assignee_id: "gone", due_date: "2000-01-01" }} members={MEMBERS} />);
  expect(screen.getByText("Former member")).toBeTruthy();
  expect(screen.queryByText(/Overdue/)).toBeNull();
  expect(today(new Date(2027, 0, 5))).toBe("2027-01-05");
});
