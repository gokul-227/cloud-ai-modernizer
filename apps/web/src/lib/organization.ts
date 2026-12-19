import type { QueryClient } from "@tanstack/react-query";
import { session, type AuditEvent } from "./api";

// Existing resource keys are local to a single organization.
export function chooseOrganization(client: QueryClient, id: string) {
  client.clear();
  session.setOrg(id);
}

export const auditKeys = {
  events: (action: string) => ["audit", "events", action] as const,
  recent: ["audit", "recent"] as const,
  verify: ["audit", "verify"] as const,
  resource: (type: string) => ["audit", "resource", type] as const,
};

/** The readable name an audit event recorded for its target, if it recorded one. */
export function auditTarget(event: Pick<AuditEvent, "details">): string | undefined {
  const { name, slug, email } = event.details ?? {};
  return [name, email, slug].find((value): value is string => typeof value === "string" && value !== "");
}
