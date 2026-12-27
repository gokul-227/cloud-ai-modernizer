import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { columnChoices, type ColumnLineage as Columns } from "@/lib/pipelines";
import { ColumnLineage } from "./ColumnLineage";

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const loc = { source: "s1", path: "models/stg_orders.sql", line: 5 };
const COLS: Columns = {
  parsed: 3, failed: 1, skipped: 0, truncated: false,
  edges: [
    { ...loc, table: "stg_orders", column: "amount", from_table: "shop.orders", from_column: "amount_cents", resolved: true },
    { ...loc, table: "customer_revenue", column: "revenue", from_table: "stg_orders", from_column: "amount", resolved: true },
    { ...loc, table: "out.t", column: "name", from_table: "", from_column: "name", resolved: false },
  ],
};
const mount = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

it("lists columns once, sources included", () => {
  expect(columnChoices(COLS.edges)).toEqual(["customer_revenue.revenue", "out.t.name", "shop.orders.amount_cents", "stg_orders.amount"]);
});

it("shows coverage honestly and loads the impact of a chosen column", async () => {
  vi.mocked(api).mockResolvedValue({
    table: "shop.orders", column: "amount_cents", truncated: false, upstream: [],
    downstream: [{ table: "customer_revenue", column: "revenue" }, { table: "stg_orders", column: "amount" }],
  });
  mount(<ColumnLineage columns={COLS} reviewId="r1" evidence={(r) => <span>{r.path}:{r.line}</span>} />);
  expect(screen.getByText(/From 3 SQL files parsed/).textContent).toContain("1 could not be parsed");
  expect(screen.getByText(/From 3 SQL files parsed/).textContent).toContain("1 column could not be traced");
  expect(screen.getByText("not traced")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Column"), { target: { value: "shop.orders.amount_cents" } });
  expect(await screen.findByText("Would break if it changes or is dropped (2)")).toBeTruthy();
  expect(api).toHaveBeenCalledWith("/api/v1/reviews/r1/lineage?impact=shop.orders.amount_cents");
  expect(screen.getAllByText("customer_revenue.revenue").some((el) => el.closest("li")?.parentElement?.className.includes("list-disc"))).toBe(true);
  expect(screen.getByText("Nothing upstream found.")).toBeTruthy();
});

it("has no picker without a review and says when nothing was found", () => {
  mount(<ColumnLineage columns={{ ...COLS, edges: [] }} evidence={() => null} />);
  expect(screen.getByText("No column lineage found.")).toBeTruthy();
  expect(screen.queryByLabelText("Column")).toBeNull();
});
