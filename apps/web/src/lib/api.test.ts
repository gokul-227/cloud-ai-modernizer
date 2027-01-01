import { downloadMyData } from "./account";
import { downloadExport } from "./reportExport";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, freshToken, session, uploadArchive } from "./api";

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

it("rotates an expiring WorkOS session once across simultaneous requests, through the cookie", async () => {
  const old = btoa(JSON.stringify({ exp: Date.now() / 1000 + 30 }));
  session.save({ access_token: "test." + old + ".test", refresh_token: null });
  expect(localStorage.getItem("acf.refresh")).toBe("cookie");
  const next = { access_token: crypto.randomUUID(), refresh_token: null };
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async path =>
    Response.json(String(path).endsWith("/refresh") ? next : {}));
  await Promise.all([api("/one"), api("/two")]);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher.mock.calls[0][0]).toContain("/workos/refresh");
  expect(fetcher.mock.calls[0][1]).toMatchObject({ credentials: "include", body: "{}" });
  expect(session.token()).toBe(next.access_token);
  expect(JSON.stringify(localStorage)).not.toContain("refresh_token");
  await session.logout();
  expect(fetcher.mock.calls[3][0]).toContain("/workos/logout");
  expect(fetcher.mock.calls[3][1]).toMatchObject({ credentials: "include" });
  expect(localStorage.getItem("acf.refresh")).toBeNull();
});

it("moves a refresh token kept by an older release into the cookie on first renewal", async () => {
  const old = btoa(JSON.stringify({ exp: Date.now() / 1000 + 30 }));
  session.setToken("test." + old + ".test");
  localStorage.setItem("acf.refresh", "legacy-refresh-token");
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ access_token: "new", refresh_token: null }));
  expect(await freshToken()).toBe("new");
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ refresh_token: "legacy-refresh-token" });
  expect(localStorage.getItem("acf.refresh")).toBe("cookie");
});

it("still asks the API to drop the refresh cookie when renewal fails at sign-out", async () => {
  const old = btoa(JSON.stringify({ exp: Date.now() / 1000 - 30 }));
  session.save({ access_token: "test." + old + ".test" });
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async path =>
    String(path).endsWith("/refresh") ? Response.json({ title: "Unauthorized" }, { status: 401 }) : new Response(null, { status: 401 }));
  await session.logout();
  const logout = fetcher.mock.calls.find(([path]) => String(path).endsWith("/workos/logout"));
  expect(logout?.[1]).toMatchObject({ credentials: "include", headers: {} });
  expect(session.token()).toBeNull();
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

describe("archive upload failures end in a message with a next step", () => {
  const file = () => new File(["PK"], "code.zip");

  it("refuses an empty file before sending it", async () => {
    const request = respond(201, {});
    await expect(uploadArchive("p", new File([], "code.zip"))).rejects.toMatchObject({ code: "invalid_archive", detail: expect.stringMatching(/upload it again/) });
    expect(request).not.toHaveBeenCalled();
  });

  it("explains a size refusal from the proxy in front of the API", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<html>413</html>", { status: 413 }));
    await expect(uploadArchive("p", file())).rejects.toMatchObject({ status: 413, detail: expect.stringMatching(/import the repository from GitHub/) });
  });

  it("adds the next step to the general request size limit", async () => {
    respond(413, { code: "too_large", title: "Request too large", detail: "Requests are limited to 50 MB" });
    await expect(uploadArchive("p", file())).rejects.toMatchObject({ detail: expect.stringMatching(/^Requests are limited to 50 MB\. Leave out dependencies/) });
  });

  it("keeps the API's own explanation", async () => {
    respond(422, { code: "no_source_code", title: "Unprocessable", detail: "The archive has no source code or text files." });
    await expect(uploadArchive("p", file())).rejects.toMatchObject({ code: "no_source_code", detail: "The archive has no source code or text files." });
  });

  it("turns a dropped connection into a clear message", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(uploadArchive("p", file())).rejects.toMatchObject({ code: "network_error", detail: expect.stringMatching(/did not reach the server\. Check your connection/) });
  });

  it("gives up on a stalled upload instead of waiting for ever", async () => {
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort());
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("aborted", "AbortError"));
    await expect(uploadArchive("p", file())).rejects.toMatchObject({ code: "upload_timeout" });
  });
});
