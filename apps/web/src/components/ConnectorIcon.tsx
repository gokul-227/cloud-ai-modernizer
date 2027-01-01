import { Bot, Bug, ChartLine, Cloud, CloudCog, FileArchive, FolderGit2, GitBranch, GitMerge, KanbanSquare, MessageSquare, MessagesSquare, Network, Plug, Workflow, type LucideIcon } from "lucide-react";
import { TONE_CHIP, type Tone } from "@/lib/palette";

// Each kind of connector keeps one colour: code orange, AI plum, chat teal, tickets gold, cloud coral, observability ink.
const CONNECTOR_ICONS: Record<string, [LucideIcon, Tone]> = {
  upload: [FileArchive, "orange"], public_git: [FolderGit2, "orange"], github: [GitBranch, "orange"],
  gitlab: [GitMerge, "orange"], bitbucket: [FolderGit2, "orange"], mcp: [Bot, "plum"],
  slack: [MessageSquare, "teal"], teams: [MessagesSquare, "teal"], jira: [KanbanSquare, "gold"],
  linear: [Workflow, "gold"], aws: [Cloud, "coral"], azure: [CloudCog, "coral"],
  gcp: [Network, "coral"], sentry: [Bug, "ink"], datadog: [ChartLine, "ink"],
};
/** Our own icon for a service; no vendor logos. */
export function ConnectorIcon({ name, small }: { name: string; small?: boolean }) {
  const [Icon, tone] = CONNECTOR_ICONS[name] ?? [Plug, "ink"];
  return <span data-tone={tone} className={`grid ${small ? "size-8" : "size-10"} shrink-0 place-items-center rounded-lg ${TONE_CHIP[tone]}`}><Icon size={small ? 16 : 20} aria-hidden /></span>;
}
