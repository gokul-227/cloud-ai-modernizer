import { downloadMyData } from "./account";
import { downloadExport } from "./reportExport";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, session, uploadArchive } from "./api";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const respond = (status: number, body: unknown) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(status === 204 ? null : JSON.stringify(body), { status }));

describe("api client", () => {
  it("sends token, organization and idempotency headers", async () => {
    session.setToken("tok");
    session.setOrg("org-1");
    const f = respond(200, { ok: true });
    await api("/api/v1/workspaces", { body: { name: "x" }, idempotencyKey: "k1" });
    const [, init] = f.mock.calls[0];
    const h = init!.headers as Record<string, string>;
    expect(init!.method).toBe("POST");
    expect(h.Authorization).toBe("Bearer tok");
    expect(h["X-Organization-Id"]).toBe("org-1");
    expect(h["Idempotency-Key"]).toBe("k1");
  });

  it("omits the organization header when org=false", async () => {
    session.setOrg("org-1");
    const f = respond(200, {});
    await api("/api/v1/me", { org: false });
    expect((f.mock.calls[0][1]!.headers as Record<string, string>)["X-Organization-Id"]).toBeUndefined();
  });

  it("maps problem+json errors to ApiError", async () => {
    respond(403, { code: "forbidden", title: "Forbidden", detail: "Missing permission: workspace:create", permission: "workspace:create" });
    const err = (await api("/api/v1/workspaces", { body: {} }).catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(403);
    expect(err.code).toBe("forbidden");
    expect(err.body?.permission).toBe("workspace:create");
  });

  it.each([null, { code: 42, title: {}, detail: [{ msg: "invalid" }] }])(
    "keeps malformed HTTP errors safe to display (%j)",
    async (body) => {
      respond(502, body);
      await expect(api("/api/v1/me")).rejects.toMatchObject({
        status: 502, code: "http_502", title: "Request failed (HTTP 502).", detail: undefined,
      });
    },
  );

  it("returns undefined for 204", async () => {
    respond(204, null);
    expect(await api("/api/v1/api-keys/1", { method: "DELETE" })).toBeUndefined();
  });
});

it("rotates an expiring WorkOS pair once across simultaneous requests", async () => {
  const old = btoa(JSON.stringify({ exp: Date.now() / 1000 + 30 }));
  session.save({ access_token: "test." + old + ".test", refresh_token: crypto.randomUUID() });
  const next = { access_token: crypto.randomUUID(), refresh_token: crypto.randomUUID() };
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async path =>
    Response.json(String(path).endsWith("/refresh") ? next : {}));
  await Promise.all([api("/one"), api("/two")]);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls[0][0]).toContain("/workos/refresh");
  expect(session.token()).toBe(next.access_token);
  expect(localStorage.getItem("acf.refresh")).toBe(next.refresh_token);
  await session.logout();
  expect(fetcher.mock.calls[3][0]).toContain("/workos/logout");
  expect(localStorage.getItem("acf.refresh")).toBeNull();
});

it("does not submit an invitation to a different organization after a tab switch", async () => {
  const request = respond(201, {});
  session.setOrg("second");
  await expect(api("/api/v1/invitations", { body: {}, expectedOrg: "first" })).rejects.toThrow(/organization changed/);
  expect(request).not.toHaveBeenCalled();
});

it("guards archive uploads across a tenant switch and lets fetch set the multipart boundary", async () => {
  const request = respond(200, { id: "archive" });
  session.setOrg("original");
  const file = new File(["local"], "source.zip");
  const pending = uploadArchive("project", file, "original");
  session.setOrg("other");
  await expect(pending).rejects.toThrow(/organization changed/);
  expect(request).not.toHaveBeenCalled();
  session.setOrg("original");
  await expect(uploadArchive("project", file, "original")).resolves.toEqual({ id: "archive" });
  const [, init] = request.mock.calls[0];
  expect(init?.headers).toMatchObject({ "X-Organization-Id": "original" });
  expect(init?.headers).not.toHaveProperty("Content-Type");
  expect((init?.body as FormData).get("file")).toBe(file);
});

it("binds ordinary requests to the team selected before awaiting authentication", async () => {
  const request = respond(200, {});
  session.setOrg("original");
  const pending = api("/api/v1/members/person", { method: "DELETE" });
  session.setOrg("other");
  await expect(pending).rejects.toThrow(/organization changed/);
  expect(request).not.toHaveBeenCalled();
});

it("rejects unreadable successful responses", async () => {
  vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response("<html/>"));
  await expect(api("/api/v1/members")).rejects.toMatchObject({code:"invalid_response"});
});

it("discards a response after an organization switch", async () => {
  session.setOrg("one");
  vi.spyOn(globalThis,"fetch").mockImplementation(async () => {
    session.setOrg("two");
    return Response.json([]);
  });
  await expect(api("/api/v1/members")).rejects.toThrow(/organization changed/);
});

it.each(["members","api-keys","roles","integrations","projects/p/sources","projects/p/environments","reviews/r/findings","reviews/r/shares"])("loads all slices of %s", async path => {
  const request = vi.spyOn(globalThis,"fetch")
    .mockResolvedValueOnce(Response.json(Array.from({length:200}, (_,i)=>i)))
    .mockResolvedValueOnce(Response.json([200]));
  expect(await api("/api/v1/"+path)).toHaveLength(201);
  expect(request.mock.calls[1][0]).toContain(path+"?offset=200");
});

it("bounds sign-in discovery and lets the user retry after a timeout", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  const request = vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (_, init) => {
    expect(init?.signal).toBe(controller.signal);
    controller.abort(new DOMException("Timeout", "TimeoutError"));
    throw controller.signal.reason;
  }).mockResolvedValueOnce(Response.json({ mode: "dev" }));
  const load = () => api("/api/v1/auth/config", { org: false });
  await expect(load()).rejects.toThrow("Sign-in request timed out");
  expect(timeout).toHaveBeenCalledWith(30000);
  expect(request).toHaveBeenCalledTimes(1);
  await expect(load()).resolves.toEqual({ mode: "dev" });
});

describe("export errors", () => {
  it.each([
    ["account", downloadMyData],
    ["report", () => downloadExport("r1", "json")],
  ] as const)("preserves HTTP status for a null %s error", async (_, download) => {
    respond(503, null);
    await expect(download()).rejects.toMatchObject({
      status: 503, code: "http_503", title: "Request failed (HTTP 503).",
    });
  });
});

it("stops when a legacy endpoint ignores offsets and repeats a full page", async () => {
  const page = Array.from({ length: 200 }, (_, id) => ({ id }));
  const fetcher = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(page))
    .mockResolvedValueOnce(Response.json(page))
    .mockResolvedValueOnce(Response.json([]));
  await expect(api("/api/v1/members")).rejects.toMatchObject({ code: "repeated_page" });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it.each([
  ["account", downloadMyData],
  ["report", () => downloadExport("r1", "json")],
] as const)("releases a stalled %s download with a retry message", async (_, download) => {
  const controller = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
    controller.abort();
    init?.signal?.throwIfAborted();
    throw new Error("Missing deadline");
  });
  await expect(download()).rejects.toThrow("Download timed out. Please try again.");
});
