import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import Privacy from "./page";

afterEach(cleanup);

it("describes self-service export and deletion and what organizations keep afterwards", () => {
  render(<Privacy />);
  const text = document.body.textContent!;
  expect(text).toContain("download a copy of your data");
  expect(text).toContain("delete your account yourself");
  expect(text).toContain("may still contain your email address (from invitations) and the IP addresses you used");
  expect(text).toContain("These records are kept for security");
  expect(text).not.toMatch(/only by an anonymous ID/);
  expect(screen.getByText("Last updated: 24 December 2026")).toBeTruthy();
});
