import { sentence } from "@/components/ui";
import type { Row } from "./actions";

/** "organizations.suspend" reads as "Organization suspended". */
export function describe(event: Row) {
  const [subject, change] = String(event.action ?? "").split(".");
  if (subject === "new_report_links") return `New report links turned ${change}`;
  const noun = { users: "User", organizations: "Organization", email: "Email", operators: "Staff access" }[subject] ?? sentence(subject);
  const verb = { suspend: "suspended", restore: "restored", reveal: "revealed", disable: "disabled" }[change] ?? `set to ${change}`;
  return `${noun} ${verb}`;
}
