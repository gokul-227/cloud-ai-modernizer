import { sentence } from "@/components/ui";

const NAMES: Record<string, string> = {
  github: "GitHub", gitlab: "GitLab", bitbucket: "Bitbucket", slack: "Slack", teams: "Microsoft Teams", jira: "Jira",
  linear: "Linear", aws: "AWS", azure: "Azure", gcp: "Google Cloud", sentry: "Sentry", datadog: "Datadog", mcp: "MCP",
};
export const providerName = (key: string) => NAMES[key] ?? sentence(key);

type Tone = "green" | "amber" | "red" | "slate";
const STATUS: Record<string, [string, Tone]> = {
  active: ["Connected", "green"], pending: ["Setup not finished", "amber"], error: ["Connection error", "red"],
  needs_reconnect: ["Reconnect", "amber"], disabled: ["Turned off", "slate"], revoked: ["Disconnected", "slate"],
};
export const integrationStatus = (status: string): [string, Tone] => STATUS[status] ?? [sentence(status), "slate"];
