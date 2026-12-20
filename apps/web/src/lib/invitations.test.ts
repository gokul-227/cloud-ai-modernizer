import { expect, it, vi } from "vitest";
import { rememberInvitation, takeInvitation } from "./invitations";

it("resumes a single invitation on a fixed local path, expiring after 15 minutes", () => {
  const token = crypto.randomUUID();
  rememberInvitation("//another.example/redirect");
  expect(takeInvitation()).toBeNull();
  rememberInvitation(token);
  expect(takeInvitation()).toBe("/accept/#token=" + token);
  expect(takeInvitation()).toBeNull();
  rememberInvitation(token);
  vi.spyOn(Date, "now").mockReturnValueOnce(Date.now() + 901000);
  expect(takeInvitation()).toBeNull();
  vi.restoreAllMocks();
});
