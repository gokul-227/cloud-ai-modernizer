import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render as mount, screen, waitFor } from "@testing-library/react";
import { api } from "@/lib/api";
import { afterEach, expect, it, vi } from "vitest";
import AIProviders from "./page";

function render(count: number, fallback: boolean) {
  const client = new QueryClient();
  client.setQueryData(["ai-providers"], {
    items: Array.from({ length: count }, (_, id) => ({ id, kind: "groq", model: "test-model", base_url: "https://example.org", key_set: true, last_four: "abcd" })),
    platform_fallback: fallback,
  });
  return renderToStaticMarkup(<QueryClientProvider client={client}><AIProviders /></QueryClientProvider>);
}

it("offers presets and a password field when empty", () => {
  const html = render(0, false);
  expect(html).toContain("Add provider");
  expect(html).toContain("Google Gemini");
  expect(html).toContain('type="password"');
  expect(html).toContain("Your code is sent only to the provider you choose.");
});

it("shows masked keys, test and order controls and stops at three", () => {
  const html = render(3, true);
  expect(html).toContain("••••abcd");
  expect(html).toContain("3. Groq");
  expect(html).toContain("Test connection");
  expect(html).toContain("Move down");
  expect(html).toContain("platform provider");
  expect(html).not.toContain("Add provider");
});

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("fills the preset, saves, tests and confirms before removal", async () => {
  const path = "/api/v1/ai-providers";
  const items: unknown[] = [];
  vi.mocked(api).mockImplementation(async (route, opts) => {
    if (route.endsWith("/test")) return { result: "auth failed" };
    if (opts?.method === "POST") {
      items.push({ id: "first", kind: "groq", base_url: "https://api.groq.com/openai/v1", model: "test-model", key_set: true, last_four: "abcd" });
    }
    if (opts?.method === "DELETE") items.pop();
    return { items: [...items], platform_fallback: false };
  });
  const client = new QueryClient();
  mount(<QueryClientProvider client={client}><AIProviders /></QueryClientProvider>);
  const add = await screen.findByRole("button", { name: "Add provider" });
  // jsdom does not implement native modal methods.
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event("close")); };
  fireEvent.click(add);
  expect(dialog.open).toBe(true);
  fireEvent.change(screen.getByLabelText("Provider"), { target: { value: "groq" } });
  expect((screen.getByLabelText(/Base URL/) as HTMLInputElement).value).toBe("https://api.groq.com/openai/v1");
  fireEvent.change(screen.getByLabelText(/Model name/), { target: { value: "test-model" } });
  fireEvent.change(screen.getByLabelText(/API key/), { target: { value: crypto.randomUUID() } });
  fireEvent.click(screen.getByText("Save"));
  fireEvent.click(await screen.findByText("Test connection"));
  expect(await screen.findByText(/auth failed/)).toBeTruthy();
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(screen.getByText("Delete"));
  expect(confirm).toHaveBeenCalledOnce();
  expect(api).not.toHaveBeenCalledWith(path + "/first", { method: "DELETE" });
  fireEvent.click(screen.getByText("Delete"));
  await waitFor(() => expect(screen.getByText("No AI provider saved yet.")).toBeTruthy());
});
