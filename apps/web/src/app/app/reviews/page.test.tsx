import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Reviews from "./page";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("links empty review and finding states to starting a review", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ items: [], next_cursor: null }));
  render(<Providers><Reviews /></Providers>);
  expect(await screen.findByText("No reviews yet")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Start your first review" }).getAttribute("href")).toBe("/app/get-started");
  expect(await screen.findByText("No completed reviews yet")).toBeTruthy();
  expect(screen.getAllByRole("link", { name: "Start a review" }).some(link => link.getAttribute("href") === "/app/get-started")).toBe(true);
});
