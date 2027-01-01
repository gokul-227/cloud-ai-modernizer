import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Finding } from "@/lib/api";
import { priorities, Priorities } from "./Priorities";
import type { ReactNode } from "react";
const wrap = (node: ReactNode) => <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>;
it("orders open findings by severity times confidence over effort and prints evidence", () => {
  const rows = ["low","medium","critical","high","critical"].map((severity,i) => ({
    severity, confidence: i === 2 ? 0.1 : 1, effort: i === 1 ? "L" : "S",
    id:String(i), status:i === 4 ? "fixed" : "open", evidence:[{path:"src/main.ts",line:4}],
    description:"Reason", title:"Check",
  } as Finding));
  expect(priorities(rows).map(f => f.id)).toEqual(["3","0","1"]);
  const html = renderToStaticMarkup(wrap(<Priorities rows={rows} canTriage={false} />));
  expect(html).toContain("src/main.ts:4");
  expect(html).toContain("Reason");
  expect(html).not.toContain("<button");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  ["Done", "fixed", null],
  ["Accept", "accepted", null],
  ["Ignore as irrelevant", "dismissed", "Not relevant to this project"],
])("records %s in one action", async (label, status, reason) => {
  const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({}));
  const row = { id: "sample", review_id: "r", status: "open", evidence: [], title: "Check" } as unknown as Finding;
  render(<QueryClientProvider client={new QueryClient()}><Priorities rows={[row]} canTriage /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: label! }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  const [url, options] = request.mock.calls[0];
  expect(String(url)).toMatch(/findings\/sample$/);
  expect(options?.method).toBe("PATCH");
  expect(JSON.parse(String(options?.body))).toEqual({ status, reason });
});

it.each([[1, "Do this first"], [2, "Do these two things first"], [3, "Do these three things first"]])(
  "titles the list by how many findings it shows (%i)", (count, title) => {
    const rows = Array.from({ length: count }, (_, i) => ({ id: String(i), status: "open", severity: "low", confidence: 1, evidence: [], title: "Check" } as unknown as Finding));
    expect(renderToStaticMarkup(wrap(<Priorities rows={rows} canTriage={false} />))).toContain(title);
  });

it("names risk and size as words and icons, never as codes", () => {
  const row = { id: "a", review_id: "r", area: "security", status: "open", severity: "high", effort: "S", confidence: 1, evidence: [], title: "Check" } as unknown as Finding;
  const html = renderToStaticMarkup(wrap(<Priorities rows={[row]} canTriage={false} />));
  expect(html).toContain("High risk");
  expect(html).toContain("Small job");
  expect(html).not.toContain("high · S");
});

it("says what a decision did and undoes it", async () => {
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}));
  const rows = ["a", "b", "c"].map(id => ({ id, review_id: "r", area: "bugs", status: "open", severity: "low", confidence: 1, evidence: [], title: `Check ${id}` } as unknown as Finding));
  render(wrap(<Priorities rows={rows} canTriage />));
  fireEvent.click(screen.getAllByRole("button", { name: "Done" })[0]);
  expect((await screen.findByRole("status")).textContent).toContain("Marked as done. Two open findings left.");
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByText("Back in the list.");
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toEqual({ status: "open", reason: null });
});
