import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render as mount, screen, waitFor } from "@testing-library/react";
import { api, session } from "@/lib/api";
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

it("explains that the trial uses platform AI only until a provider is added", () => {
  const html = render(0, true);
  expect(html).toContain("free trial reviews use the platform");
  expect(html).toContain("Trial only");
});

it("shows masked keys, test and order controls and stops at three", () => {
  const html = render(3, true);
  expect(html).toContain("••••abcd");
  expect(html).toContain("3. Groq");
  expect(html).toContain("Test connection");
  expect(html).toContain("Move down");
  expect(html).toContain("Platform AI is never used as a fallback");
  expect(html).toContain("Never used");
  expect(html).not.toContain("Add provider");
});

vi.mock("@/lib/api", async (orig) => ({ ...await orig<object>(), api: vi.fn() }));

afterEach(() => {
  cleanup();
  localStorage.clear();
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
  expect((await screen.findByText(/auth failed/)).getAttribute("role")).toBe("alert");
  fireEvent.click(screen.getByText("Delete"));
  expect(screen.getByRole("dialog").textContent).toContain("test-model");
  expect(api).not.toHaveBeenCalledWith(path + "/first", expect.objectContaining({ method: "DELETE" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete provider" }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Add your first provider" })).toBeTruthy());
});

it("clears the typed key on an endpoint change and binds the save to the original team", async () => {
  session.setOrg("original");
  vi.mocked(api).mockResolvedValue({ items: [], platform_fallback: false });
  mount(<QueryClientProvider client={new QueryClient()}><AIProviders /></QueryClientProvider>);
  const add = await screen.findByRole("button", { name: "Add provider" });
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  fireEvent.click(add);
  fireEvent.change(screen.getByLabelText(/API key/), { target: { value: crypto.randomUUID() } });
  fireEvent.change(screen.getByLabelText(/Base URL/), { target: { value: "https://provider.example/v1" } });
  expect((screen.getByLabelText(/API key/) as HTMLInputElement).value).toBe("");
  fireEvent.change(screen.getByLabelText(/Model name/), { target: { value: "test-model" } });
  fireEvent.change(screen.getByLabelText(/API key/), { target: { value: crypto.randomUUID() } });
  session.setOrg("other");
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/ai-providers", expect.objectContaining({
    method: "POST", expectedOrg: "original",
  })));
});

it("opens the add dialog with the provider chosen from the list", async () => {
  vi.mocked(api).mockResolvedValue({ items: [], platform_fallback: false });
  mount(<QueryClientProvider client={new QueryClient()}><AIProviders /></QueryClientProvider>);
  const chip = await screen.findByRole("button", { name: "Add Mistral" });
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => { dialog.open = true; };
  fireEvent.click(chip);
  expect(dialog.open).toBe(true);
  expect((dialog.querySelector("select") as HTMLSelectElement).value).toBe("mistral");
  expect((screen.getByLabelText(/Base URL/) as HTMLInputElement).value).toBe("https://api.mistral.ai/v1");
});

it("lists providers without add buttons once three are set up", () => {
  const html = render(3, false);
  expect(html).toContain("Google Gemini");
  expect(html).not.toContain('aria-label="Add Google Gemini"');
});
