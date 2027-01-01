import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowedProperties, featureFor, optedOut, pageCategory, referrerType, track, trackOnce } from "./analytics";
import { attributionHeader, captureAttribution, clearAttribution } from "./attribution";
import taxonomy from "./analytics-taxonomy.json";
import { session } from "./api";

function setPrivacy(dnt: string | null, gpc?: boolean) {
  Object.defineProperty(navigator, "doNotTrack", { value: dnt, configurable: true });
  Object.defineProperty(navigator, "globalPrivacyControl", { value: gpc, configurable: true });
}

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); setPrivacy(null, undefined); });
afterEach(() => { vi.restoreAllMocks(); });

describe("allow-list", () => {
  it("keeps only listed properties with token values from the vocabulary", () => {
    expect(allowedProperties("search_performed", { area: "projects", results: 4, q: "payroll system", filters: 1 }))
      .toEqual({ area: "projects", results: 4, filters: 1 });
    expect(allowedProperties("feature_used", { feature: "my private project" })).toEqual({});
    expect(allowedProperties("feature_used", { feature: "not_a_feature" })).toEqual({});
    expect(allowedProperties("landing_viewed", { page: "pricing", url: "https://x/?email=a@b.c" })).toEqual({ page: "pricing" });
  });
  it("every client event has an allow-list", () => {
    for (const name of taxonomy.client_events) expect(taxonomy.properties).toHaveProperty(name);
  });
});

describe("sending", () => {
  it("sends anonymous events to /visit without any id or cookie", () => {
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    track("landing_viewed", { page: "home", referrer: "direct", email: "a@b.c" });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/v1\/analytics\/visit$/);
    expect(JSON.parse(String(init?.body))).toEqual({ name: "landing_viewed", props: { page: "home", referrer: "direct" } });
    expect(init?.headers).not.toHaveProperty("Authorization");
    expect(init?.credentials).toBeUndefined();
    expect(document.cookie).toBe("");
  });
  it("drops signed-in-only events when signed out", () => {
    const fetcher = vi.spyOn(globalThis, "fetch");
    track("feature_used", { feature: "reviews" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("uses /events with the session when signed in", () => {
    vi.spyOn(session, "token").mockReturnValue("tok");
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    track("feature_used", { feature: "reviews" });
    expect(String(fetcher.mock.calls[0][0])).toMatch(/\/analytics\/events$/);
  });
  it.each([["1", undefined], [null, true]])("DNT %s / GPC %s turn everything off", (dnt, gpc) => {
    setPrivacy(dnt, gpc);
    const fetcher = vi.spyOn(globalThis, "fetch");
    expect(optedOut()).toBe(true);
    track("landing_viewed", { page: "home" });
    captureAttribution("?utm_source=news");
    expect(fetcher).not.toHaveBeenCalled();
    expect(attributionHeader()).toEqual({});
  });
  it("trackOnce sends once per tab session", () => {
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    trackOnce("landing", "landing_viewed", { page: "home" });
    trackOnce("landing", "landing_viewed", { page: "home" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("never throws when the network fails", () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    expect(() => track("landing_viewed", {})).not.toThrow();
  });
});

describe("attribution", () => {
  it("keeps first-touch utm and ref in sessionStorage, drops utm_term, sends it once", () => {
    captureAttribution("?utm_source=Newsletter&utm_medium=email&utm_campaign=Jan%202027&utm_term=cobol+payroll&ref=partner-1");
    captureAttribution("?utm_source=second");
    const header = attributionHeader()["X-ASM-Attribution"];
    const params = new URLSearchParams(header);
    expect(Object.fromEntries(params)).toEqual({ utm_source: "newsletter", utm_medium: "email", utm_campaign: "jan_2027", ref: "partner-1" });
    expect(header).not.toContain("cobol");
    expect(document.cookie).toBe("");
    clearAttribution();
    expect(attributionHeader()).toEqual({});
  });
  it("ignores free text values", () => {
    captureAttribution("?utm_source=a%40b.com");
    expect(attributionHeader()).toEqual({});
  });
});

describe("categories", () => {
  it("maps pages, referrers and screens to closed vocabularies", () => {
    expect(pageCategory("/")).toBe("home");
    expect(pageCategory("/quick-scan/")).toBe("quick_scan");
    expect(pageCategory("/whatever/")).toBe("other");
    expect(referrerType("", "a.com")).toBe("direct");
    expect(referrerType("https://www.google.com/search?q=x", "a.com")).toBe("search");
    expect(referrerType("https://www.linkedin.com/feed", "a.com")).toBe("social");
    expect(referrerType("https://a.com/pricing", "a.com")).toBe("internal");
    expect(featureFor("/app/projects/")).toBe("projects");
    expect(featureFor("/pricing/")).toBeNull();
    for (const f of ["dashboard", "projects", "reviews", "integrations", "api_keys", "get_started"]) {
      expect(taxonomy.vocabulary.feature).toContain(f);
    }
  });
});
