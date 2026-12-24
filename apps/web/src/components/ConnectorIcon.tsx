import { Bot, Bug, ChartLine, Cloud, CloudCog, FileArchive, FolderGit2, GitBranch, GitMerge, KanbanSquare, MessageSquare, MessagesSquare, Network, Plug, Workflow, type LucideIcon } from "lucide-react";

const CONNECTOR_ICONS: Record<string, [LucideIcon, string]> = {
  upload: [FileArchive, ""], public_git: [FolderGit2, ""], github: [GitBranch, ""],
  gitlab: [GitMerge, ""], bitbucket: [FolderGit2, ""], mcp: [Bot, ""],
  slack: [MessageSquare, ""], teams: [MessagesSquare, ""], jira: [KanbanSquare, ""],
  linear: [Workflow, ""], aws: [Cloud, ""], azure: [CloudCog, ""],
  gcp: [Network, ""], sentry: [Bug, ""], datadog: [ChartLine, ""],
};
/** Our own icon for a service; no vendor logos. */
export function ConnectorIcon({ name, small }: { name: string; small?: boolean }) {
  const [Icon] = CONNECTOR_ICONS[name] ?? [Plug, ""];
  return <span className={`grid ${small ? "size-8" : "size-10"} shrink-0 place-items-center rounded-lg bg-pressed text-fg`}><Icon size={small ? 16 : 20} aria-hidden /></span>;
}
