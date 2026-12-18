import type { QueryClient } from "@tanstack/react-query";
import { session } from "./api";

// Existing resource keys are local to a single organization.
export function chooseOrganization(client: QueryClient, id: string) {
  client.clear();
  session.setOrg(id);
}

export const auditKeys = {
  events: (action: string) => ["audit", "events", action] as const,
  recent: ["audit", "recent"] as const,
  verify: ["audit", "verify"] as const,
};
