import type { Evidence } from "./api";

type Location = { source: string; path: string; line: number };
export type Pipelines = {
  inventory: (Location & { tech: string; name: string; detail: string })[];
  lineage: (Location & { job: string; action: "reads" | "writes"; kind: string; name: string })[];
  truncated: boolean;
  /** Cost drivers from infrastructure code, no prices (ASM-F-041); absent on older reviews. */
  cost_drivers?: (Location & { service: string; driver: string; detail: string })[];
  /** Data platform sub-score (ASM-F-042); absent on older reviews. */
  score?: { value: number; method: string; issues: { rule_id: string; severity: string; weight: number }[] };
  /** Data quality and governance signals (ASM-F-039); absent on older reviews. */
  governance?: {
    dbt_models: number; dbt_tested: number; test_coverage: number | null; frameworks: string[];
    pii_columns: number; pii_unprotected: number; masking_policies: boolean; contracts: boolean; ownership: boolean;
    basis: string;
  };
  /** Lakehouse readiness (ASM-F-035); absent on older reviews and repositories without S3. */
  lake?: {
    score: number; met: number; total: number; basis: string; row_formats: Location | null;
    items: { key: string; label: string; met: boolean; evidence: Location | null; advice: string | null }[];
  };
};

export function fileLink(project: string, { source, path, line }: Partial<Evidence>) {
  if (!source || !path || path === "[REDACTED]" || !line) return null;
  const query = new URLSearchParams({ id: project, source, file: path });
  return "/app/projects/detail/?" + query + "#L" + line;
}
