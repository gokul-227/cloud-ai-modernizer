import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { shippedChecks } from "@/lib/dataChecks";
import DataPipelinesPage from "./page";

afterEach(cleanup);

it("lists the shipped data-engineering checks and no unverified claims", () => {
  const { container } = render(<DataPipelinesPage />);
  expect(screen.getByRole("heading", { name: "Data-engineering checks" })).toBeTruthy();
  expect(shippedChecks.map(([t]) => t)).toEqual([
    "AWS Glue", "Amazon Redshift", "Apache Spark", "Apache Airflow", "EMR, Kinesis, Firehose, MSK, Lambda and Step Functions",
    "Snowflake and Databricks", "Data quality and governance",
  ]);
  expect(screen.getByText("Glue tasks without Retry and Catch")).toBeTruthy();
  expect(screen.getByText("COPY without ANALYZE")).toBeTruthy();
  expect(screen.getByText("Job bookmarks without transformation_ctx")).toBeTruthy();
  expect(container.textContent).not.toMatch(/SOC ?2|certif|enterprise-ready|guarantee|\d+% (faster|cheaper)/i);
});
