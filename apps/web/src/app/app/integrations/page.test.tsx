import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Providers } from "../../providers";
import Integrations from "./page";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("explains disconnected and unavailable integrations with a project action", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/integrations/catalogue")) return Response.json([]);
    if (url.includes("/integrations")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Integrations /></Providers>);
  expect(await screen.findByText("No services connected yet")).toBeTruthy();
  expect(await screen.findByText(/No integrations are available in the catalogue right now/)).toBeTruthy();
  expect(screen.getAllByRole("link", { name: /add .*repository|add uploads and public repositories/i }).length).toBeGreaterThan(0);
});

it("finishes a Slack install from the URL fragment with a POST, then clears the code from the address bar", async () => {
  window.history.replaceState(null, "", "/app/integrations/#slack_code=c0de&slack_state=st4te");
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("/integrations/slack/complete")) return Response.json({ id: "i1", provider: "slack", status: "active" });
    if (url.includes("/integrations/catalogue")) return Response.json([]);
    if (url.includes("/integrations")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Integrations /></Providers>);
  expect(await screen.findByText("Slack is connected.")).toBeTruthy(); // the existing ?connected banner, once
  const done = calls.find(c => c.url.includes("/integrations/slack/complete"));
  expect(done?.init?.method).toBe("POST");
  expect(JSON.parse(String(done?.init?.body))).toEqual({ code: "c0de", state: "st4te" });
  expect(window.location.hash).toBe("");
  expect(window.location.href).not.toContain("c0de");
});

it("narrows the catalogue to one group and keeps reads and actions folded", async () => {
  const card = (key: string, name: string, category: string) => ({ key, name, category, status: "planned", description: `${name} link`, reads: ["repositories"], actions: [] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    const url = String(input);
    if (url.includes("/integrations/catalogue")) return Response.json([card("github", "GitHub", "code"), card("jira", "Jira", "tickets")]);
    if (url.includes("/integrations")) return Response.json([]);
    return Response.json({ items: [] });
  });
  render(<Providers><Integrations /></Providers>);
  expect(await screen.findByText("Jira link")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Code" }));
  expect(screen.queryByText("Jira link")).toBeNull();
  expect(screen.getByText("GitHub link")).toBeTruthy();
  expect(screen.getAllByText("What it reads and can do")).toHaveLength(1);
});
