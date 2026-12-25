import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { shippedChecks } from "@/lib/dataChecks";
import DataPipelinesPage from "./page";

afterEach(cleanup);

it("lists the shipped Glue, Redshift, Spark and Airflow checks and no unverified claims", () => {
  const { container } = render(<DataPipelinesPage />);
  expect(screen.getByRole("heading", { name: "Checks for Glue, Redshift, Spark and Airflow" })).toBeTruthy();
  expect(shippedChecks.map(([t]) => t)).toEqual(["AWS Glue", "Amazon Redshift", "Apache Spark", "Apache Airflow"]);
  expect(screen.getByText("COPY without ANALYZE")).toBeTruthy();
  expect(screen.getByText("Job bookmarks without transformation_ctx")).toBeTruthy();
  expect(container.textContent).not.toMatch(/SOC ?2|certif|enterprise-ready|guarantee|\d+% (faster|cheaper)/i);
});
