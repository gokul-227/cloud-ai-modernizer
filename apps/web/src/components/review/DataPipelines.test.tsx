import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DataPipelines } from "./DataPipelines";

afterEach(cleanup);

it("distinguishes an empty scan", () => {
  render(<DataPipelines project="p" data={{ inventory: [], lineage: [], truncated: false }} />);
  expect(screen.getByText("No data pipelines found in this source")).toBeTruthy();
});

it("links inventory, lineage and pipeline findings to the reviewed source", () => {
  const location = { path: "models/a&b.sql", source: "s", line: 4 };
  render(<DataPipelines project="p" data={{
    inventory: [{ ...location, tech: "dbt", name: "sales", detail: "incremental" }],
    lineage: [{ ...location, job: "sales", action: "reads", kind: "table", name: "orders" }],
    truncated: true,
  }} findings={[{
    id: "f", review_id: "r", area: "performance", severity: "medium", rule_id: "data.star",
    title: "Check columns", description: "All columns are read.", recommendation: "Name the columns.",
    status: "open", origin: "analyzer", confidence: 1, effort: null, status_reason: null,
    evidence: [{ ...location, type: "code" }],
  }]} />);
  expect(screen.getByText("incremental")).toBeTruthy();
  expect(screen.getByText("orders")).toBeTruthy();
  expect(screen.getByText("Name the columns.")).toBeTruthy();
  expect(screen.getByRole("status")).toBeTruthy();
  const links = screen.getAllByRole("link", { hidden: true });
  expect(links).toHaveLength(3);
  for (const link of links) expect(link.getAttribute("href")).toBe("/app/projects/detail/?id=p&source=s&file=models%2Fa%26b.sql#L4");
});
