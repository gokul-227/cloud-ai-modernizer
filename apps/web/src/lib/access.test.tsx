import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { allows, useAccess } from "./access";
import { api, session } from "./api";

vi.mock("./api", async (original) => ({ ...(await original<typeof import("./api")>()), api: vi.fn() }));
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}>{children}</QueryClientProvider>
);
beforeEach(() => { vi.spyOn(session, "org").mockReturnValue("org-1"); });
afterEach(() => { vi.restoreAllMocks(); vi.mocked(api).mockReset(); });

test("a scoped role only counts for its own workspace or project", () => {
  const access = { organization: ["project:read"], scopes: { ws1: ["project:create"] } };
  expect(allows(access, "project:read")).toBe(true);
  expect(allows(access, "project:create")).toBe(false);
  expect(allows(access, "project:create", ["ws2", null, undefined])).toBe(false);
  expect(allows(access, "project:create", ["ws1"])).toBe(true);
});

test("answers no while loading, then follows the API", async () => {
  vi.mocked(api).mockResolvedValue({ organization: ["org:read"], scopes: { ws1: ["project:create"] } });
  const { result } = renderHook(() => useAccess(), { wrapper });
  expect(result.current.loading).toBe(true);
  expect(result.current.can("org:read")).toBe(false);
  await waitFor(() => expect(result.current.can("org:read")).toBe(true));
  expect(result.current.can("project:create")).toBe(false);
  expect(result.current.canAnywhere("project:create")).toBe(true);
  expect(result.current.canGrant({ permissions: ["org:read"] })).toBe(true);
  expect(result.current.canGrant({ permissions: ["org:read", "org:delete"] })).toBe(false);
});

test("a failed lookup does not lock people out", async () => {
  vi.mocked(api).mockRejectedValue(new Error("offline"));
  const { result } = renderHook(() => useAccess(), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.can("org:update")).toBe(true);
});
