import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";
import { session } from "./api";
import { auditKeys, chooseOrganization } from "./organization";

it("drops tenant data when choosing another organization", () => {
  const client = new QueryClient();
  client.setQueryData(["members"], ["previous"]);
  client.setQueryData(auditKeys.recent, { items: [] });
  chooseOrganization(client, "next");
  expect(session.org()).toBe("next");
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  session.setOrg(null);
});

it.each(["recent", "verify"])("keeps the %s audit filter separate from other responses", action => {
  const client = new QueryClient();
  client.setQueryData(auditKeys.recent, { items: [] });
  client.setQueryData(auditKeys.verify, { valid: true });
  expect(client.getQueryData(auditKeys.events(action))).toBeUndefined();
});
