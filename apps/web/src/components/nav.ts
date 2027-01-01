// Every page in MASTER_SPEC §6. `href` is set only for pages backed by working APIs; the rest
// are shown disabled with the phase that delivers them (no placeholder screens).
export type NavItem = { label: string; href?: string; phase?: number };
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/app/dashboard/" },
      { label: "Workspaces", href: "/app/workspaces/" },
      { label: "Projects", href: "/app/projects/" },
      { label: "Reports", phase: 4 },
      { label: "Notifications", phase: 13 },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { label: "Integrations", href: "/app/integrations/" },
      { label: "Repository explorer", phase: 3 },
      { label: "Repository intelligence", phase: 3 },
      { label: "Architecture explorer", phase: 4 },
      { label: "Reviews", href: "/app/reviews/" }, // spec: modernization assessment
      { label: "Cloud inventory", phase: 4 },
      { label: "Architecture comparison", phase: 5 },
      { label: "Cost intelligence", phase: 5 },
      { label: "Data engineering", phase: 10 },
      { label: "Customer feedback", phase: 11 },
    ],
  },
  {
    label: "Engineering",
    items: [
      { label: "Agent management", phase: 6 },
      { label: "Agent run history", phase: 6 },
      { label: "Software factory", phase: 8 },
      { label: "Coding sessions", phase: 8 },
      { label: "Pull requests", phase: 8 },
      { label: "Code review", phase: 8 },
      { label: "Migration projects", phase: 9 },
      { label: "Migration execution", phase: 9 },
      { label: "DevOps operations", phase: 12 },
    ],
  },
  {
    label: "Organization",
    items: [
      { label: "Members & roles", href: "/app/members/" },
      { label: "API keys & MCP", href: "/app/api-keys/" },
      { label: "Audit log", href: "/app/audit/" },
      { label: "Settings", href: "/app/settings/" },
      { label: "Your account", href: "/app/settings/account/" },
      { label: "Security & governance", phase: 13 },
      { label: "Billing", phase: 13 },
    ],
  },
];

export function searchPages(query: string) {
  const term = query.trim().toLowerCase();
  return NAV.flatMap(group => group.items).filter(item => item.href && item.label.toLowerCase().includes(term));
}

// Five places (owner decision 2027-01-01): Home, Projects, Reviews, Connections, Team. Settings is not a tab: it opens
// from the gear and the account menu. Each section's left rail lists only its own pages. `match` decides which
// section owns the current address.
export type Section = { key: string; label: string; href: string; match: string[]; /** False: reached from the top bar, not a tab. */ tab?: false; items: { label: string; href: string; permission?: string }[] };

export const SECTIONS: Section[] = [
  { key: "home", label: "Home", href: "/app/dashboard/", match: ["/app/dashboard/", "/app/get-started/", "/app/explore/"],
    items: [{ label: "Dashboard", href: "/app/dashboard/" }, { label: "Start a review", href: "/app/get-started/" }, { label: "Explore everything", href: "/app/explore/" }] },
  { key: "projects", label: "Projects", href: "/app/projects/", match: ["/app/projects/", "/app/workspaces/"],
    items: [{ label: "All projects", href: "/app/projects/" }, { label: "Workspaces", href: "/app/workspaces/" }] },
  { key: "reviews", label: "Reviews", href: "/app/reviews/", match: ["/app/reviews/"],
    items: [{ label: "All reviews", href: "/app/reviews/" }] },
  { key: "connections", label: "Connections", href: "/app/integrations/",
    match: ["/app/integrations/", "/app/link-slack/", "/app/api-keys/", "/app/settings/ai-provider/"],
    items: [
      { label: "Integrations", href: "/app/integrations/" },
      { label: "AI provider", href: "/app/settings/ai-provider/" },
      { label: "Your Slack account", href: "/app/link-slack/" },
      { label: "API keys & MCP", href: "/app/api-keys/", permission: "apikeys:manage" },
    ] },
  { key: "people", label: "Team", href: "/app/members/", match: ["/app/members/", "/app/audit/"],
    items: [{ label: "Members & roles", href: "/app/members/" }, { label: "Audit log", href: "/app/audit/", permission: "audit:read" }] },
  { key: "settings", label: "Settings", href: "/app/settings/", tab: false, match: ["/app/settings/"],
    items: [
      { label: "Organization", href: "/app/settings/" },
      { label: "Your account", href: "/app/settings/account/" },
      { label: "Usage", href: "/app/settings/usage/" },
      { label: "Plan", href: "/app/settings/plan/" },
    ] },
];

/** The places shown as tabs in the top bar (bottom bar on phones). */
export const TABS = SECTIONS.filter(section => section.tab !== false);

/** The section that owns `pathname`; the most specific match wins. */
export function sectionFor(pathname: string): Section | undefined {
  return SECTIONS.find(section => section.match.some(prefix => pathname.startsWith(prefix)));
}

/** The rail item for `pathname`: the longest matching address, so /settings/ai-provider/ is not also /settings/. */
export function activeItem(section: Section | undefined, pathname: string): string | undefined {
  return section?.items.filter(item => pathname.startsWith(item.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}
