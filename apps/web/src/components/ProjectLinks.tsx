import type { TabItem } from "@/components/Tabs";

/** One tab row for a project, in the order people use it; report sections open the latest finished report. */
export function projectTabs(project: string, review?: string): TabItem[] {
  const report = review && `/app/reviews/detail/?id=${encodeURIComponent(review)}`;
  return [
    ...(report ? [{ key: "findings", label: "Findings", href: report + "#findings" }, { key: "architecture", label: "Architecture and cost", href: report + "#architecture" }] : []),
    { key: "migration", label: "Migration plan" },
    { key: "ask", label: "Ask the code", href: `?id=${encodeURIComponent(project)}&tab=3#repository` },
    ...(report ? [{ key: "share", label: "Share", href: report + "#export" }] : []),
    { key: "repository", label: "Repository" }, { key: "review", label: "Review" },
    { key: "connections", label: "Connections" }, { key: "environments", label: "Environments" },
  ];
}
