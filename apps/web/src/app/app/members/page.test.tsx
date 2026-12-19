import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Members from "./page";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("shows inline feedback and does not send an invalid invitation", async () => {
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/invitations")) return Response.json({ items: [], next_cursor: null });
    if (url.includes("/roles")) return Response.json([{ key: "developer", name: "Developer", permissions: [], builtin: true }]);
    return Response.json([]);
  });
  render(<Providers><Members /></Providers>);
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "bad-address" } });
  fireEvent.submit(screen.getByRole("button", { name: "Create invitation" }).closest("form")!);
  expect((await screen.findByRole("alert")).textContent).toContain("Enter a valid email address.");
  expect(fetcher.mock.calls.some(([input, init]) => String(input).includes("/api/v1/invitations") && init?.method === "POST")).toBe(false);
});
