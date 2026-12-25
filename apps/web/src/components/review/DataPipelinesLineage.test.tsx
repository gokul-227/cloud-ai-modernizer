import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { DataPipelines } from "./DataPipelines";

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));
vi.mock("./MermaidDiagram", () => ({ MermaidDiagram: ({ chart, label }: { chart: string; label: string }) => <pre aria-label={label}>{chart}</pre> }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const location = { path: "models/a.sql", source: "s", line: 4 };
const DATA = {
  inventory: [{ ...location, tech: "dbt", name: "sales", detail: "" }],
  lineage: [{ ...location, job: "sales", action: "reads" as const, kind: "table", name: "orders" }],
  truncated: false,
};
const mount = (reviewId?: string) => render(
  <QueryClientProvider client={new QueryClient()}><DataPipelines project="p" data={DATA} reviewId={reviewId} /></QueryClientProvider>,
);

it("shows the lineage diagram from the API and downloads it", async () => {
  vi.mocked(api).mockResolvedValue({ mermaid: "flowchart LR\n  n1 -->|reads| n0", edges: 120, total: 300, truncated: true });
  const create = vi.fn(() => "blob:x");
  vi.stubGlobal("URL", { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() });
  mount("r1");
  expect((await screen.findByLabelText("Data lineage diagram")).textContent).toContain("-->|reads|");
  expect(screen.getByText("Showing 120 of 300 links.")).toBeTruthy();
  expect(vi.mocked(api)).toHaveBeenCalledWith("/api/v1/reviews/r1/lineage");
  fireEvent.click(screen.getByRole("button", { name: /Markdown/ }));
  expect(create).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
});

it("shows no diagram when the API has none or no review id is given", async () => {
  vi.mocked(api).mockResolvedValue({ mermaid: null, edges: 0, total: 0, truncated: false });
  mount("r2");
  expect(await screen.findByText("orders")).toBeTruthy();
  expect(screen.queryByLabelText("Data lineage diagram")).toBeNull();
  cleanup();
  mount();
  expect(vi.mocked(api)).toHaveBeenCalledTimes(1);
});
