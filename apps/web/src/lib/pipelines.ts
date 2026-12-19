import type { Evidence } from "./api";

type Location = { source: string; path: string; line: number };
export type Pipelines = {
  inventory: (Location & { tech: string; name: string; detail: string })[];
  lineage: (Location & { job: string; action: "reads" | "writes"; kind: string; name: string })[];
  truncated: boolean;
};

export function fileLink(project: string, { source, path, line }: Partial<Evidence>) {
  if (!source || !path || path === "[REDACTED]" || !line) return null;
  const query = new URLSearchParams({ id: project, source, file: path });
  return "/app/projects/detail/?" + query + "#L" + line;
}
