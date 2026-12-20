import { Bot, Bug, ChartLine, Cloud, CloudCog, FileArchive, FolderGit2, GitBranch, GitMerge, KanbanSquare, MessageSquare, MessagesSquare, Network, Plug, Workflow, type LucideIcon } from "lucide-react";

const CONNECTOR_ICONS: Record<string, [LucideIcon, string]> = {
  upload: [FileArchive, "from-blue-500 to-cyan-400"], public_git: [FolderGit2, "from-emerald-500 to-teal-500"], github: [GitBranch, "from-slate-700 to-slate-900"],
  gitlab: [GitMerge, "from-orange-500 to-amber-500"], bitbucket: [FolderGit2, "from-blue-600 to-indigo-500"], mcp: [Bot, "from-violet-500 to-indigo-500"],
  slack: [MessageSquare, "from-pink-500 to-fuchsia-500"], teams: [MessagesSquare, "from-indigo-500 to-violet-500"], jira: [KanbanSquare, "from-blue-500 to-blue-700"],
  linear: [Workflow, "from-violet-600 to-slate-700"], aws: [Cloud, "from-amber-500 to-orange-500"], azure: [CloudCog, "from-sky-500 to-blue-600"],
  gcp: [Network, "from-emerald-500 to-green-600"], sentry: [Bug, "from-purple-600 to-pink-500"], datadog: [ChartLine, "from-violet-500 to-purple-700"],
};
/** Our own icon for a service; no vendor logos. */
export function ConnectorIcon({ name, small }: { name: string; small?: boolean }) {
  const [Icon, tile] = CONNECTOR_ICONS[name] ?? [Plug, "from-slate-500 to-slate-600"];
  return <span className={`grid ${small ? "size-8" : "size-10"} shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white ${tile}`}><Icon size={small ? 16 : 20} aria-hidden /></span>;
}
