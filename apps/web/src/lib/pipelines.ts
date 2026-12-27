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
  /** Column-level lineage from dbt models and CREATE/INSERT ... SELECT (ASM-F-036); absent on older reviews. */
  columns?: ColumnLineage;
  /** Lakehouse readiness (ASM-F-035); absent on older reviews and repositories without S3. */
  lake?: {
    score: number; met: number; total: number; basis: string; row_formats: Location | null;
    items: { key: string; label: string; met: boolean; evidence: Location | null; advice: string | null }[];
  };
};

export type ColumnEdge = Location & {
  table: string; column: string; from_table: string; from_column: string; resolved: boolean;
};
export type ColumnLineage = { edges: ColumnEdge[]; parsed: number; failed: number; skipped: number; truncated: boolean };
export type ColumnImpact = {
  table: string; column: string; truncated: boolean;
  upstream: { table: string; column: string }[]; downstream: { table: string; column: string }[];
};

/** Every column that appears in the lineage, as "table.column", sorted. */
export function columnChoices(edges: ColumnEdge[]): string[] {
  const out = new Set<string>();
  for (const e of edges) {
    out.add(`${e.table}.${e.column}`);
    if (e.resolved) out.add(`${e.from_table}.${e.from_column}`);
  }
  return [...out].sort();
}

export function fileLink(project: string, { source, path, line }: Partial<Evidence>) {
  if (!source || !path || path === "[REDACTED]" || !line) return null;
  const query = new URLSearchParams({ id: project, source, file: path });
  return "/app/projects/detail/?" + query + "#L" + line;
}
