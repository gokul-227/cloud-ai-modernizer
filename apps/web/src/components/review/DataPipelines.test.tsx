import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DataPipelines, technology } from "./DataPipelines";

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

it("groups pipeline findings and inventory by technology", () => {
  const location = { path: "jobs/a.py", source: "s", line: 2 };
  const finding = (id: string, rule_id: string, title: string) => ({
    id, review_id: "r", area: "performance", severity: "medium", rule_id, title, description: "d", recommendation: "r",
    status: "open", origin: "analyzer", confidence: 1, effort: null, status_reason: null, evidence: [],
  });
  render(<DataPipelines project="p" data={{
    inventory: [{ ...location, tech: "AWS Glue", name: "a", detail: "" }, { ...location, tech: "AWS Glue", name: "b", detail: "" },
      { ...location, tech: "Spark", name: "c", detail: "" }],
    lineage: [], truncated: false,
  }} findings={[finding("1", "data.glue.timeout", "Glue job without a timeout"),
    finding("2", "data.spark.cross_join", "Explicit cross join"), finding("3", "data.glue.version", "Old Glue")] as never} />);
  expect(screen.getByText("AWS Glue · 2")).toBeTruthy();
  expect(screen.getByText("Spark · 1")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "AWS Glue (2)" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Spark (1)" })).toBeTruthy();
});

it("maps rule ids to technologies", () => {
  expect(technology("data.redshift.dist")).toBe("Amazon Redshift");
  expect(technology("data.driver")).toBe("Spark");
  expect(technology("data.retry")).toBe("Airflow");
  expect(technology("data.commit")).toBe("Kafka");
  expect(technology("data.tests")).toBe("SQL and dbt");
  expect(technology("data.emr.spot")).toBe("Amazon EMR");
  expect(technology("data.firehose.buffering")).toBe("Kinesis and Firehose");
  expect(technology("data.sfn.glue_sync")).toBe("Step Functions");
  expect(technology("data.databricks.runtime")).toBe("Databricks");
  expect(technology("data.legacy_etl")).toBe("Legacy ETL");
  expect(technology("data.url")).toBe("Other");
});

it("explains lakehouse readiness item by item", () => {
  const location = { path: "jobs/load.py", source: "s", line: 3 };
  render(<DataPipelines project="p" data={{
    inventory: [{ ...location, tech: "Spark", name: "load", detail: "" }], lineage: [], truncated: false,
    lake: {
      score: 50, met: 1, total: 2, basis: "Signals found in code.", row_formats: null,
      items: [
        { key: "columnar", label: "Columnar file format", met: true, evidence: location, advice: null },
        { key: "lifecycle", label: "Storage lifecycle rules", met: false, evidence: null, advice: "Add lifecycle rules." },
      ],
    },
  }} />);
  expect(screen.getByText("Lakehouse readiness: 1 of 2 (50%)")).toBeTruthy();
  expect(screen.getByText("Met")).toBeTruthy();
  expect(screen.getByText("Missing")).toBeTruthy();
  expect(screen.getByText("Add lifecycle rules.")).toBeTruthy();
});

it("shows governance signals with dbt test coverage", () => {
  const location = { path: "models/a.sql", source: "s", line: 1 };
  render(<DataPipelines project="p" data={{
    inventory: [{ ...location, tech: "dbt", name: "a", detail: "" }], lineage: [], truncated: false,
    governance: {
      dbt_models: 3, dbt_tested: 1, test_coverage: 33, frameworks: ["dbt-expectations"], pii_columns: 2,
      pii_unprotected: 1, masking_policies: false, contracts: true, ownership: false, basis: "Column names only.",
    },
  }} />);
  expect(screen.getByText("dbt models with tests: 1 of 3 (33%)")).toBeTruthy();
  expect(screen.getByText("Data quality frameworks: dbt-expectations")).toBeTruthy();
  expect(screen.getByText(/Columns named like personal data: 2, without tags: 1/)).toBeTruthy();
  expect(technology("data.governance.pii")).toBe("Data governance");
});

it("shows the data platform score when the review has one", () => {
  const location = { path: "a.py", source: "s", line: 1 };
  const base = { inventory: [{ ...location, tech: "Spark", name: "a", detail: "" }], lineage: [], truncated: false };
  render(<DataPipelines project="p" data={{ ...base, score: { value: 74, method: "Same formula.", issues: [{ rule_id: "data.x", severity: "medium", weight: 4 }] } }} />);
  expect(screen.getByText("Data platform score: 74/100")).toBeTruthy();
  cleanup();
  render(<DataPipelines project="p" data={base} />);
  expect(screen.queryByText(/Data platform score/)).toBeNull();
});

it("lists cost drivers with their evidence and no prices", () => {
  const location = { path: "infra/a.tf", source: "s", line: 2 };
  render(<DataPipelines project="p" data={{
    inventory: [{ ...location, tech: "Amazon EMR", name: "x", detail: "" }], lineage: [], truncated: false,
    cost_drivers: [{ ...location, service: "Amazon EMR", driver: "Instance hours", detail: "On-demand instances only" }],
  }} />);
  expect(screen.getByText("Cost drivers (1)")).toBeTruthy();
  expect(screen.getByText(/On-demand instances only/)).toBeTruthy();
  expect(screen.getByText(/No prices/)).toBeTruthy();
});
