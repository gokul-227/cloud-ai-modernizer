/**
 * First-touch campaign attribution (docs/analytics/EVENTS.md): utm_source/medium/campaign/content and ref
 * from the landing URL, kept in sessionStorage (never a cookie, gone when the tab closes) and sent once,
 * on the sign-in request that may create the account, in the X-ASM-Attribution header. utm_term (search
 * words) is never kept. Nothing is kept when DNT or Global Privacy Control is on.
 */
import { optedOut } from "./analytics";

const KEY = "asm.attribution";
const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "ref"] as const;

export function captureAttribution(search: string = typeof location === "undefined" ? "" : location.search): void {
  if (optedOut()) return;
  try {
    if (sessionStorage.getItem(KEY)) return; // first touch wins
    const params = new URLSearchParams(search);
    const kept = new URLSearchParams();
    for (const key of KEYS) {
      const value = params.get(key)?.trim().toLowerCase().replace(/[\s+]+/g, "_");
      if (value && /^[a-z0-9][a-z0-9_.-]{0,39}$/.test(value)) kept.set(key, value);
    }
    if ([...kept.keys()].length) sessionStorage.setItem(KEY, kept.toString());
  } catch { /* storage blocked: no attribution */ }
}

export function attributionHeader(): Record<string, string> {
  if (optedOut()) return {};
  try {
    const value = sessionStorage.getItem(KEY);
    return value ? { "X-ASM-Attribution": value } : {};
  } catch { return {}; }
}

export function clearAttribution(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}
