import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import Terms from "../terms/page";
import Privacy from "../privacy/page";
import Legal from "./page";
afterEach(cleanup);
it("renders legal page headings and contact email", () => { for (const [Component, heading] of [[Terms, "Terms"], [Privacy, "Privacy notice"], [Legal, "Contact and legal notice"]] as const) { render(<Component />); expect(screen.getByRole("heading", { name: heading })).toBeTruthy(); expect(screen.getAllByText("contact@ai-software-modernizer.com").length).toBeGreaterThan(0); cleanup(); } });

it("privacy notice limits invitation scrubbing to organizations the person belongs to", () => {
  render(<Privacy />);
  expect(screen.getByText(/invitations addressed to you in organizations you belong to/)).toBeTruthy();
  cleanup();
});
