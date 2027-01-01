import type { Pipelines } from "./pipelines";
// Typed client for the control-plane API. Errors follow RFC 9457 problem+json.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";
/** A full address people can copy into other tools. The live build calls the API on its own origin, so API_URL is empty there. */
export const absoluteApiUrl = (path: string, base: string = API_URL) =>
  new URL(path, base || (typeof window === "undefined" ? "http://localhost" : window.location.origin)).href;
const TOKEN_KEY = "acf.token";
const ORG_KEY = "acf.org";
// Set when the session can be renewed. The refresh token itself is an HttpOnly cookie that page scripts
// never see (docs/security/session-storage.md); older sessions may still hold the token here until their
// first renewal moves it into the cookie.
const REFRESH_KEY = "acf.refresh";
const IN_COOKIE = "cookie";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public title: string,
    public detail?: string | null,
    public body?: Record<string, unknown>,
  ) {
    super(detail || title);
  }
}

export const session = {
  token: () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  setToken(t: string | null) {
    localStorage.removeItem(REFRESH_KEY);
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  },
  save(pair: TokenPair) {
    session.setToken(pair.access_token);
    localStorage.setItem(REFRESH_KEY, IN_COOKIE);
  },
  async logout() {
    try {
      if (localStorage.getItem(REFRESH_KEY)) {
        // Called even when renewal fails: the answer removes the refresh cookie either way.
        const token = await freshToken().catch(() => null);
        await fetch(API_URL + "/api/v1/auth/workos/logout", {
          method: "POST", headers: token ? { Authorization: "Bearer " + token } : {}, credentials: "include",
          keepalive: true, signal: AbortSignal.timeout(5000),
        });
      }
    } catch { /* Local sign-out must also work offline. */ }
    finally { session.setToken(null); }
  },
  org: () => (typeof window === "undefined" ? null : localStorage.getItem(ORG_KEY)),
  setOrg: (o: string | null) => (o ? localStorage.setItem(ORG_KEY, o) : localStorage.removeItem(ORG_KEY)),
};

/** The refresh token arrives as an HttpOnly cookie; the body field stays null. */
export type TokenPair = { access_token: string; refresh_token?: string | null; new_org?: string | null };

export function refreshDelay() {
  const part = session.token()?.split(".")[1];
  if (!part || !localStorage.getItem(REFRESH_KEY)) return null;
  try {
    const { exp } = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return Number.isFinite(exp) ? exp * 1000 - Date.now() - 60000 : null;
  } catch { return null; }
}

let refreshing: Promise<string | null> | undefined;
export async function freshToken(): Promise<string | null> {
  const delay = refreshDelay();
  if (delay === null || delay > 0) return session.token();
  async function rotate() {
    const stored = localStorage.getItem(REFRESH_KEY);
    if (stored && (refreshDelay() ?? 1) <= 0) {
      const body = stored === IN_COOKIE ? {} : { refresh_token: stored };
      const pair = await api<TokenPair>("/api/v1/auth/workos/refresh", { body, org: false });
      if (localStorage.getItem(REFRESH_KEY) === stored) session.save(pair);
    }
    return session.token();
  }
  refreshing ??= (navigator.locks ? navigator.locks.request(REFRESH_KEY, rotate).then(value => value) : rotate())
    .finally(() => { refreshing = undefined; });
  return refreshing;
}

export function responseError(res: Response, data: unknown): ApiError {
  const problem = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {};
  const text = (value: unknown) => typeof value === "string" && value.trim() ? value : undefined;
  return new ApiError(
    res.status,
    text(problem.code) ?? `http_${res.status}`,
    text(problem.title) ?? text(res.statusText) ?? `Request failed (HTTP ${res.status}).`,
    text(problem.detail),
    problem,
  );
}

type Opts = { method?: string; body?: unknown; org?: boolean; expectedOrg?: string | null; idempotencyKey?: string; blob?: boolean; signal?: AbortSignal; headers?: Record<string, string> };

export async function api<T>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { ...opts.headers, Accept: "application/json" };
  const expectedOrg = opts.expectedOrg === undefined && opts.org !== false ? session.org() : opts.expectedOrg;
  const authRequest = path.startsWith("/api/v1/auth/");
  const token = authRequest ? null : await freshToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const org = session.org();
  if (expectedOrg !== undefined && expectedOrg !== org) {
    throw new Error("Your organization changed. Reload before continuing.");
  }
  if (opts.org !== false && org) headers["X-Organization-Id"] = org;
  if (opts.body !== undefined && !(opts.body instanceof FormData)) headers["Content-Type"] = "application/json";
  if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
  const signal = opts.signal ?? (authRequest ? AbortSignal.timeout(30000) : undefined);
  function checkTimeout() {
    if (signal?.aborted) throw new Error("Sign-in request timed out. Please try again.");
  }
  const res = await fetch(`${API_URL}${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    // Sign-in answers set and read the refresh cookie, also when the API is on another local port.
    headers, signal, credentials: authRequest ? "include" : undefined,
    body: opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body),
  }).catch((error) => {
    checkTimeout();
    throw error;
  });
  if (expectedOrg !== undefined && session.org() !== expectedOrg) {
    throw new Error("Your organization changed. Reload before continuing.");
  }
  if (res.status === 204) return undefined as T;
  if (opts.blob && res.ok) return (await res.blob()) as T;
  const data = await res.json().catch(() => {
    checkTimeout();
    if (res.ok) throw new ApiError(502, "invalid_response", "The service returned an unreadable response. Try again.");
    return {};
  });
  if (!res.ok) throw responseError(res, data);
  // Legacy array routes now return bounded slices. Keep complete lists for search, counts and pickers.
  if (!opts.method && opts.body === undefined && Array.isArray(data) && data.length === 200 &&
      /^\/api\/v1\/(members|api-keys|roles|integrations|projects\/[^/]+\/(sources|environments)|reviews\/[^/]+\/(findings|shares))$/.test(path)) {
    const pages = new Set([JSON.stringify(data)]);
    let more = true;
    while (more) {
      const rows = await api<unknown[]>(path + "?offset=" + data.length, { ...opts, expectedOrg });
      if (rows.length === 200) {
        const page = JSON.stringify(rows);
        if (pages.has(page)) {
          throw new ApiError(502, "repeated_page", "The service repeated a page of results. Try again.");
        }
        pages.add(page);
      }
      data.push(...rows);
      more = rows.length === 200;
    }
  }
  return data as T;
}

// ---- API types (mirror apps/api schemas)
export type Org = { archive_days?: number; id: string; name: string; slug: string; created_at: string };
export type Me = {
  is_staff?: boolean;
  id: string;
  email: string;
  display_name: string;
  memberships: { organization: Org; role_key: string; role_name: string }[];
};
/** `total` counts the matches on every page. */
export type Page<T> = { items: T[]; next_cursor: string | null; total?: number | null };
export type Workspace = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  created_at: string;
  archived_at: string | null;
  /** Active projects, on workspace lists only. */
  project_count?: number | null;
};
export type Project = Omit<Workspace, "project_count"> & { workspace_id: string; settings?: Record<string, unknown> };
export type Environment = { id: string; project_id: string; key: string; name: string; tier: string; created_at: string };
export type Member = { user_id: string; email: string; display_name: string; role_key: string; joined_at: string };
export type Role = { key: string; name: string; builtin: boolean; permissions: string[] };
export type Invitation = {
  id: string;
  email: string;
  role_key: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
  accept_token?: string;
  emailed?: boolean;
};
export type ApiKey = {
  id: string;
  name: string;
  prefix: string;
  role_key: string;
  created_at: string;
  expires_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
  key?: string;
};
export type AuditEvent = {
  id: number;
  occurred_at: string;
  actor_type: string;
  actor_id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  request_id: string | null;
  details: Record<string, unknown>;
  hash: string;
};

// ---- Product review
export const AREAS = [
  "requirements",
  "architecture",
  "cloud",
  "features",
  "bugs",
  "security",
  "code_quality",
  "performance",
  "cost",
] as const;
export type Area = (typeof AREAS)[number];
export const AREA_LABEL: Record<Area, string> = {
  requirements: "Requirements",
  architecture: "Architecture",
  cloud: "Cloud",
  features: "Features",
  bugs: "Bugs & reliability",
  security: "Security",
  code_quality: "Code quality",
  performance: "Performance",
  cost: "Cost",
};
export type Source = {
  id: string;
  project_id: string;
  kind: "requirements" | "archive" | "git" | "github";
  name: string;
  origin_url: string | null;
  size_bytes: number;
  stats: Record<string, number | string>;
  /** Git imports run in the background: pending -> ready | failed. Other kinds are always ready. */
  status?: "pending" | "ready" | "failed";
  created_at: string;
};
export type TargetArchitecture = {
  cloud: string;
  overview: string;
  components: { name: string; service: string; why: string }[];
  migration_steps: string[];
};
export type Review = {
  id: string;
  project_id: string;
  status: "queued" | "running" | "completed" | "failed";
  stage: string | null;
  product_stage: string;
  target_cloud: string | null;
  source_ids: string[];
  profile: Record<string, unknown> & {
    pipelines?: Pipelines;
    ai?: { product_understanding?: string; requirements_refined?: string[]; requirements_basis?: "requirements" | "inferred_from_code"; target_architecture?: TargetArchitecture };
    /** AI feature ideas: kept apart from findings and not counted in the score. */
    suggestions?: Suggestion[];
  };
  scores: Partial<Record<Area, number | null>>;
  overall_score: number | null;
  summary: string | null;
  coverage: {
    ai?: {
      used: boolean;
      model?: string;
      /** Model used per AI stage, so provider fallbacks are visible. */
      models?: { summary?: string; cloud_options?: string; narrative?: string };
      reason?: string;
      partial?: boolean;
      partial_reason?: string;
      cloud_retry?: CloudRetry;
      narrative_retry?: CloudRetry;
      review_retry?: CloudRetry;
    };
    excluded?: { excluded_files: number; by_reason: Record<string, number>; skipped_at_load?: number };
    dependencies?: { checked: boolean; pinned_dependencies?: number; vulnerable_packages?: number; error?: string; reason?: string };
    /** Read-only cloud scan (AWS): what was inventoried and which checks ran or were denied. */
    cloud?: CloudCoverage;
    not_analysed?: Area[];
    files_analysed?: number;
    /** Share of review areas the overall score covers (it averages only analysed areas). */
    score_coverage?: { analysed: number; total: number; percent: number };
  };
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  finding_counts: FindingCounts;
  open_findings?: number;
  project_name?: string | null;
};
/** Figures over all reviews. Scores and findings come from each project's latest completed review. */
export type ReviewSummary = {
  total: number;
  in_progress: number;
  completed: number;
  failed: number;
  projects_reviewed: number;
  average_score: number | null;
  findings: Record<Finding["severity"], number>;
};
/** Severity counts exclude dependency roll-up children and unverified AI claims, which are counted apart. */
export type FindingCounts = Partial<Record<"critical" | "high" | "medium" | "low" | "info", number>> & {
  /** Non-info findings that count in the score. */
  scored?: number;
  /** AI feature suggestions (not findings). */
  suggestions?: number;
  /** AI claims awaiting verification (info, not scored). */
  needs_verification?: number;
  /** Per-package dependency findings grouped under the roll-up finding. */
  dependencies_rollup?: number;
};
export type Evidence = {
  type: string;
  path?: string;
  line?: number;
  snippet?: string;
  source?: string;
  id?: string;
  url?: string;
  /** flow.* findings: CWE id and OWASP Top 10 category. */
  cwe?: string;
  owasp?: string;
  /** ai_context: an AI finding folded into this one as a duplicate. */
  title?: string;
  text?: string;
  verified?: boolean;
  /** needs_verification: the severity the AI claimed before it was downgraded. */
  claimed_severity?: string;
  reason?: string;
  /** rollup: dependency roll-up counts. */
  packages?: number;
  advisories?: number;
};
export type Suggestion = { title: string; kind: "new" | "enhance" | "build"; why: string; effort: "S" | "M" | "L" | null; origin?: "ai" | "requirements" };
export type Finding = {
  id: string;
  review_id: string;
  area: Area;
  severity: "critical" | "high" | "medium" | "low" | "info";
  title: string;
  description: string;
  recommendation: string;
  rule_id: string;
  origin: "analyzer" | "ai";
  confidence: number;
  effort: "S" | "M" | "L" | null;
  evidence: Evidence[];
  status: "open" | "accepted" | "dismissed" | "fixed";
  status_reason: string | null;
  assignee_id?: string | null;
  due_date?: string | null;
};

export type FindingComment = { id: string; finding_id: string; author_id: string | null; author_name: string | null; body: string; created_at: string };

/** Let fetch supply the multipart boundary while sharing auth and tenant checks. */
export const UPLOAD_TIMEOUT_MS = 15 * 60_000;
const SMALLER = "Leave out dependencies, build output and media files, or import the repository from GitHub instead.";

/** Upload a code archive. Every failure ends in a message that says what to do next. */
export async function uploadArchive(projectId: string, file: File, expectedOrg = session.org()): Promise<Source> {
  if (file.size === 0) throw new ApiError(422, "invalid_archive", "The file is empty", "The file is empty. Choose the .zip of your project and upload it again.");
  const form = new FormData();
  form.append("file", file);
  const signal = AbortSignal.timeout(UPLOAD_TIMEOUT_MS);
  try {
    return await api<Source>(`/api/v1/projects/${projectId}/sources/archive`, { body: form, expectedOrg, signal });
  } catch (error) {
    if (error instanceof ApiError) {
      // A proxy in front of the API may refuse a large body before the API can explain it.
      if (error.status === 413 && !error.detail?.includes("GitHub")) {
        const why = error.detail ? `${error.detail.replace(/\.?$/, ".")}` : "The archive is too large to upload.";
        throw new ApiError(413, "too_large", "The archive is too large to upload", `${why} ${SMALLER}`);
      }
      throw error;
    }
    if (signal.aborted) throw new ApiError(408, "upload_timeout", "The upload took too long", `The upload took too long. Check your connection and try again. ${SMALLER}`);
    if (error instanceof TypeError) throw new ApiError(0, "network_error", "The upload did not reach the server", "The upload did not reach the server. Check your connection and try again.");
    throw error;
  }
}

// ---- Integrations
export type Connector = {
  key: string;
  name: string;
  category: "code" | "chat" | "tickets" | "cloud" | "observability" | "agent";
  setup: string;
  description: string;
  reads: string[];
  actions: string[];
  status: "available" | "needs_platform_setup" | "planned";
  extra?: Record<string, string>;
};
export type Integration = {
  id: string;
  provider: string;
  external_id: string;
  display_name: string;
  status: string;
  config: Record<string, unknown>;
  created_at: string;
  last_event_at: string | null;
};

// ---- Ticket trackers (Jira / Linear)
export const TRACKERS = ["jira", "linear"] as const;
export type Tracker = (typeof TRACKERS)[number];
export const isTracker = (p: string): p is Tracker => (TRACKERS as readonly string[]).includes(p);
export type TrackerTarget = { id: string; key: string; name: string };
export type JiraIssueType = { id: string; name: string };

/** The issue type the server picks when none is chosen: Task, else Bug, else the first one. */
export function defaultIssueType(types: JiraIssueType[]): JiraIssueType | undefined {
  const byName = (n: string) => types.find((t) => t.name.toLowerCase() === n);
  return byName("task") ?? byName("bug") ?? types[0];
}
export type FindingTicket = {
  id: string;
  finding_id: string;
  integration_id: string;
  provider: Tracker;
  target: string;
  external_key: string;
  url: string;
  created_at: string;
  created: boolean;
};

/** Request body for POST /findings/{id}/ticket: Jira takes a project key (and optional issue type), Linear a team id. */
export function ticketRequest(provider: Tracker, integrationId: string, target: string, issueType?: string) {
  return provider === "jira"
    ? { integration_id: integrationId, project_key: target, ...(issueType ? { issue_type: issueType } : {}) }
    : { integration_id: integrationId, team_id: target };
}

export interface CloudCoverage {
  checked: boolean;
  reason?: string;
  provider?: string;
  regions?: string[];
  checks_ok?: string[];
  errors?: Record<string, string>;
  inventory?: Record<string, number>;
  findings?: number;
}

/** Background retry of rate-limited cloud options (coverage.ai.cloud_retry). */
export type CloudRetry = {
  pending: boolean;
  attempts: number;
  max_attempts?: number;
  last_error?: string;
  succeeded?: boolean;
  /** ISO time of the next scheduled attempt. */
  next_attempt_at?: string;
  /** Set on cloud_retry when it re-runs as part of review_retry. */
  waiting_for?: string;
};

export function cloudOptionsPending(r: { status: string; coverage?: { ai?: { cloud_retry?: CloudRetry } } } | undefined): boolean {
  return !!r && r.status === "completed" && !!r.coverage?.ai?.cloud_retry?.pending;
}

/** Background retry of a rate-limited migration plan (coverage.ai.narrative_retry). */
export function narrativePending(r: { status: string; coverage?: { ai?: { narrative_retry?: CloudRetry } } } | undefined): boolean {
  return !!r && r.status === "completed" && !!r.coverage?.ai?.narrative_retry?.pending;
}

/** A tracker site dropped from the latest consent: its old grant no longer works. */
export function needsReconnect(i: { status: string }): boolean {
  return i.status === "needs_reconnect";
}

/** Site names the OAuth callback skipped because another organization already connected them. */
export function skippedSites(params: URLSearchParams | null): string[] {
  const raw = params?.get("skipped");
  return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : [];
}

/** Allow large exports two minutes, including the response body. */
export async function fetchDownload(url: string, headers: Record<string, string>) {
  const signal = AbortSignal.timeout(120_000);
  try {
    const res = await fetch(url, { headers, signal });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw responseError(res, data);
    }
    return { blob: await res.blob(), headers: res.headers };
  } catch (error) {
    if (signal.aborted) throw new Error("Download timed out. Please try again.");
    throw error;
  }
}
