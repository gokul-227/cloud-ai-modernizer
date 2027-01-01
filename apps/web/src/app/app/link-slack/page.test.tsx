import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import LinkSlackPage from "./page";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/app/link-slack/" }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("lists the steps to get a link as plain tiles, not cards inside the card", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json([]));
  render(<Providers><LinkSlackPage /></Providers>);
  const step = (await screen.findByText("Open a direct message with the bot")).closest("li")!;
  expect(step.className).not.toContain("panel");
  expect(step.parentElement!.children).toHaveLength(3);
});
