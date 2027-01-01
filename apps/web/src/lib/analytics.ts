/**
 * Product analytics from the browser (docs/analytics/EVENTS.md): interaction events only, sent to our own
 * API (which forwards to PostHog EU when configured). No SDK, no cookies, no ids, no typed text.
 * DNT or Global Privacy Control switches everything off. Properties are cut to the event's allow-list
 * and closed vocabularies (analytics-taxonomy.json, kept equal to the server by a test).
 */
import taxonomy from "./analytics-taxonomy.json";
import { API_URL, session } from "./api";

export type ClientEvent = (typeof taxonomy.client_events)[number];
type Value = string | number | boolean;
const PROPS = taxonomy.properties as Record<string, string[]>;
const VOCAB = taxonomy.vocabulary as Record<string, string[]>;
const ANON = new Set(taxonomy.anonymous_events);
const TOKEN = /^[a-z0-9][a-z0-9_.-]{0,39}$/;

export function optedOut(nav: Navigator | undefined = typeof navigator === "undefined" ? undefined : navigator): boolean {
  if (!nav) return true;
  const gpc = (nav as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
  const dnt = nav.doNotTrack === "1" || (typeof window !== "undefined" && (window as Window & { doNotTrack?: string }).doNotTrack === "1");
  return gpc || dnt;
}

export function allowedProperties(name: string, props: Record<string, unknown> = {}): Record<string, Value> {
  const keys = PROPS[name] ?? [];
  const out: Record<string, Value> = {};
  for (const [key, value] of Object.entries(props)) {
    if (!keys.includes(key)) continue;
    if (typeof value === "boolean") out[key] = value;
    else if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1_000_000) out[key] = Math.round(value);
    else if (typeof value === "string" && TOKEN.test(value) && (!VOCAB[key] || VOCAB[key].includes(value))) out[key] = value;
  }
  return out;
}

/** Fire-and-forget; never throws, never blocks the page. */
export function track(name: ClientEvent, props: Record<string, unknown> = {}): void {
  if (optedOut() || !taxonomy.client_events.includes(name)) return;
  const token = session.token();
  if (!token && !ANON.has(name)) return;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    void fetch(`${API_URL}/api/v1/analytics/${token ? "events" : "visit"}`, {
      method: "POST", headers, keepalive: true,
      body: JSON.stringify({ name, props: allowedProperties(name, props) }),
    }).catch(() => undefined);
  } catch { /* analytics never breaks the app */ }
}

/** Once per tab session for a given key (a screen, a step): keeps volume inside the free tier. */
export function trackOnce(key: string, name: ClientEvent, props: Record<string, unknown> = {}): void {
  try {
    const flag = `asm.tracked.${key}`;
    if (sessionStorage.getItem(flag)) return;
    sessionStorage.setItem(flag, "1");
  } catch { return; }
  track(name, props);
}

export function pageCategory(path: string): string {
  const first = path.split("/").filter(Boolean)[0] ?? "";
  if (!first) return "home";
  const map: Record<string, string> = {
    pricing: "pricing", product: "product", guides: "guides", faq: "faq", security: "security",
    "quick-scan": "quick_scan", privacy: "legal", terms: "legal", impressum: "legal", legal: "legal",
  };
  return map[first] ?? "other";
}

export function referrerType(referrer: string, host: string): string {
  if (!referrer) return "direct";
  let from: URL;
  try { from = new URL(referrer); } catch { return "other"; }
  if (from.host === host) return "internal";
  if (/(^|\.)(google|bing|duckduckgo|yahoo|ecosia|baidu|yandex)\./.test(from.hostname)) return "search";
  if (/(^|\.)(linkedin|twitter|x|facebook|reddit|news\.ycombinator|mastodon|bsky|youtube)\./.test(from.hostname + ".")) return "social";
  return "other";
}

/** App screen -> feature name for feature_used (closed vocabulary). */
export function featureFor(path: string): string | null {
  const parts = path.split("/").filter(Boolean);
  if (parts[0] !== "app") return null;
  const map: Record<string, string> = {
    dashboard: "dashboard", projects: "projects", reviews: "reviews", integrations: "integrations",
    members: "members", workspaces: "workspaces", audit: "audit", "api-keys": "api_keys",
    settings: "settings", "get-started": "get_started",
  };
  if (parts[1] === "reviews" && parts.length > 2) return parts.includes("plan") ? "migration_plan" : "review_report";
  if (parts[1] === "projects" && parts.includes("repository")) return "repository";
  return map[parts[1] ?? "dashboard"] ?? null;
}
