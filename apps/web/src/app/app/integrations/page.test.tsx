import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Integrations from "./page";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("explains disconnected and unavailable integrations with a project action", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/integrations/catalogue")) return Response.json([]);
    if (url.includes("/integrations")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Integrations /></Providers>);
  expect(await screen.findByText("No services connected yet")).toBeTruthy();
  expect(await screen.findByText(/No integrations are available in the catalogue right now/)).toBeTruthy();
  expect(screen.getAllByRole("link", { name: /add .*repository|add uploads and public repositories/i }).length).toBeGreaterThan(0);
});
