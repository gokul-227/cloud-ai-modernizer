import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.resetModules(); });

// The live site is built with an empty API address, because the API shares its origin.
it.each([["", location.origin], ["https://api.example.org", "https://api.example.org"]])("gives agents a full MCP address when the API address is %j", async (base, origin) => {
  vi.stubEnv("NEXT_PUBLIC_API_URL", base);
  vi.resetModules();
  const { McpSetup } = await import("./McpSetup");
  render(<McpSetup />);
  expect(JSON.parse(screen.getByLabelText("configuration").textContent!).mcpServers["ai-software-modernizer"].url).toBe(`${origin}/mcp`);
  const { absoluteApiUrl } = await import("@/lib/api");
  expect(absoluteApiUrl("/api/v1/projects")).toBe(`${origin}/api/v1/projects`);
});
