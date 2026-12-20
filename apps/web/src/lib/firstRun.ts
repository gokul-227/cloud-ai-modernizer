/** Pure helpers for the first-run wizard (workspace + project -> source -> options -> review). */

export const STEPS = ["project", "source", "options"] as const;
export type Step = (typeof STEPS)[number];
export const STEP_LABEL: Record<Step, string> = {
  project: "Workspace and project",
  source: "Add a source",
  options: "Stage, cloud and start",
};

export type SourceKind = "requirements" | "git" | "github" | "archive";
export const SOURCE_KINDS: { kind: SourceKind; label: string; hint: string }[] = [
  { kind: "requirements", label: "Requirements or idea", hint: "Paste a description, PRD or notes. Ideal for idea-stage products." },
  { kind: "git", label: "Public Git URL", hint: "A public repository URL. A snapshot is imported; nothing is executed." },
  { kind: "github", label: "Your GitHub repos", hint: "Needs the GitHub integration to be connected first." },
  { kind: "archive", label: "Upload code (.zip)", hint: "A .zip of your repository, up to 50 MB." },
];

export const STAGES = [
  { value: "idea", label: "Idea / planning" },
  { value: "early", label: "Early build / MVP" },
  { value: "growth", label: "Live and growing" },
  { value: "mature", label: "Mature / finishing" },
] as const;

export const CLOUDS = [
  { value: "undecided", label: "Not decided — recommend one" },
  { value: "aws", label: "AWS" },
  { value: "azure", label: "Azure" },
  { value: "gcp", label: "Google Cloud" },
] as const;

export const MAX_ARCHIVE_BYTES = 50_000_000;

export const invalidSlug = (slug: string) => !!slug && (slug.length < 3 || slug.length > 63 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug));

export const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 63).replace(/-$/, "").padEnd(3, "0");

export type SourceDraft = {
  kind: SourceKind;
  requirements: string;
  url: string;
  githubIntegration: string;
  githubRepo: string;
  file: { name: string; size: number } | null;
};

export const emptySource = (): SourceDraft => ({
  kind: "requirements",
  requirements: "",
  url: "",
  githubIntegration: "",
  githubRepo: "",
  file: null,
});

export function isPublicGitUrl(url: string): boolean {
  const value = url.trim();
  const match = /^https:\/\/(?:github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+\/[\w.-]+(?:\/(?:-\/)?(?:tree|src)\/([\w./-]+))?\/?$/.exec(value);
  return value.length <= 500 && !!match && !match[1]?.includes("..");
}

/** Returns a human-readable problem with the draft, or null when it can be submitted. */
export function sourceError(d: SourceDraft): string | null {
  switch (d.kind) {
    case "requirements":
      if (d.requirements.trim().length > 200_000) return "Keep requirements within 200,000 characters.";
      return d.requirements.trim().length < 20 ? "Describe the product in at least 20 characters." : null;
    case "git":
      return isPublicGitUrl(d.url) ? null : "Enter a public GitHub, GitLab or Bitbucket HTTPS URL such as https://github.com/owner/repo.";
    case "github":
      return d.githubIntegration && d.githubRepo ? null : "Choose a repository.";
    case "archive":
      if (!d.file) return "Choose a .zip file.";
      if (!d.file.name.toLowerCase().endsWith(".zip")) return "The file must be a .zip archive.";
      if (!d.file.size) return "Choose a non-empty .zip file.";
      return d.file.size > MAX_ARCHIVE_BYTES ? "The archive is larger than 50 MB." : null;
  }
}

/** JSON request for the non-upload source kinds (archives use the multipart helper). */
export function sourceRequest(projectId: string, d: SourceDraft): { path: string; body: Record<string, string> } | null {
  const base = `/api/v1/projects/${projectId}/sources`;
  switch (d.kind) {
    case "requirements":
      return { path: `${base}/requirements`, body: { name: "Product requirements", content: d.requirements.trim() } };
    case "git":
      return { path: `${base}/git`, body: { url: d.url.trim() } };
    case "github":
      return { path: `${base}/github`, body: { integration_id: d.githubIntegration, repository: d.githubRepo } };
    case "archive":
      return null;
  }
}

/** Suggested default stage: no code usually means the product is still an idea. */
export const defaultStage = (kind: SourceKind) => (kind === "requirements" ? "idea" : "early");

export const reviewHref = (id: string) => `/app/reviews/detail/?id=${encodeURIComponent(id)}`;

export type FirstRunState = { projects: number; reviews: number; members: number; hasProvider: boolean };
export function firstRunChecklist(s: FirstRunState) {
  return [
    { id: "code", label: "Create a project", href: "/app/get-started/", done: s.projects > 0 },
    { id: "review", label: "Run your first review", href: "/app/get-started/", done: s.reviews > 0 },
    { id: "provider", label: "Add your AI key", href: "/app/settings/ai-provider/", done: s.hasProvider },
    { id: "teammate", label: "Invite a teammate", href: "/app/members/#invite", done: s.members > 1 },
  ];
}
export function trialMessage(c: { has_org_provider: boolean; trial_exhausted: boolean; platform_fallback?: boolean; ai_providers?: string[] }, canAddKey = true) {
  if (c.has_org_provider) return "AI reviews use your organization’s configured provider.";
  if (c.trial_exhausted) return `Your free AI review trial is used. ${canAddKey ? "Add an AI key" : "Ask an owner or admin to add an AI key"} to enable AI analysis.`;
  if (c.platform_fallback === false || c.ai_providers?.length === 0) return `Static checks are available. ${canAddKey ? "Add your own AI key" : "Ask an owner or admin to add an AI key"} for AI analysis.`;
  return `Your free AI review trial is available.${canAddKey ? " Add your own key any time." : ""}`;
}

export function canAdvance(
  step: Step,
  s: { workspaceName: string; workspaceId: string; projectName: string; source: SourceDraft },
): boolean {
  if (step === "project") return (s.workspaceId !== "" || s.workspaceName.trim().length >= 2) && s.projectName.trim().length >= 2;
  if (step === "source") return sourceError(s.source) === null;
  return true;
}
