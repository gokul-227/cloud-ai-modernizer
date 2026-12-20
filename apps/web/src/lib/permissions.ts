// Plain words for the permission keys in apps/api/src/acf/rbac.py.
const LABELS: Record<string, string> = {
  "org:read": "View the organization", "org:update": "Change organization settings", "org:delete": "Delete the organization",
  "members:read": "View members", "members:manage": "Invite and manage members", "roles:manage": "Create custom roles",
  "apikeys:manage": "Create and revoke API keys", "audit:read": "Read the audit log", "billing:manage": "Manage billing",
  "workspace:read": "View workspaces", "workspace:create": "Create workspaces", "workspace:update": "Rename and archive workspaces", "workspace:delete": "Delete workspaces",
  "project:read": "View projects", "project:create": "Create projects", "project:update": "Change projects", "project:delete": "Delete projects",
  "environment:manage": "Manage environments", "integration:read": "View integrations", "integration:manage": "Connect and disconnect integrations",
  "repository:analyze": "Add code and run reviews", "cloud:read": "View cloud accounts", "cloud:write": "Change cloud accounts",
  "architecture:manage": "Manage architecture", "migration:manage": "Manage migrations", "task:create": "Create tasks",
  "agent:run": "Run agents", "agent:manage": "Manage agents", "pr:review": "Triage findings and create tickets",
  "approval:standard": "Approve standard changes", "approval:critical": "Approve critical changes",
  "data_engineering:manage": "Manage data engineering", "security:manage": "Manage security", "reports:read": "Read reports",
};

const GROUPS: [string, string[]][] = [
  ["Organization and people", ["org", "members", "roles", "apikeys", "audit", "billing"]],
  ["Workspaces and projects", ["workspace", "project", "environment"]],
  ["Code and reviews", ["repository", "pr", "reports", "architecture", "migration", "data_engineering"]],
  ["Connections and cloud", ["integration", "cloud"]],
  ["Automation and approvals", ["task", "agent", "approval", "security"]],
];

export const permissionLabel = (key: string) => LABELS[key] ?? key;

/** Permissions grouped by area, in a fixed order. Keys this file does not know are kept under "Other". */
export function groupPermissions(keys: string[]): [string, string[]][] {
  const known = GROUPS.map(([label, areas]): [string, string[]] => [label, keys.filter((key) => areas.includes(key.split(":")[0]))]);
  const areas = GROUPS.flatMap(([, list]) => list);
  return [...known, ["Other", keys.filter((key) => !areas.includes(key.split(":")[0]))] as [string, string[]]].filter(([, list]) => list.length);
}
