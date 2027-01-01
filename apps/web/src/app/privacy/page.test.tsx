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
  expect(screen.getByText("Last updated: 1 January 2027")).toBeTruthy();
});

it("discloses product analytics without content and the own-provider rule", () => {
  render(<Privacy />);
  const text = document.body.textContent!;
  expect(text).toContain("never records your code, documents, names, email address, prompts or what you type into search");
  expect(text).toContain("without cookies, session recordings or location lookup");
  expect(text).toContain("Do Not Track or Global Privacy Control");
  expect(text).toContain("sessionStorage, not a cookie");
  expect(text).toContain("the platform's providers are never used");
});

it("states how long audit records are kept", () => {
  render(<Privacy />);
  const text = document.body.textContent!;
  expect(text).toContain("are kept until you delete them");
  expect(text).toContain("deleted automatically one year after they happen");
  expect(text).toContain("Organizations keep their audit history for one year (see above)");
});
