import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import Landing from "./page";

afterEach(cleanup);

it("labels the report as an example and sends both review actions to sign-in", () => {
  render(<Landing />);
  expect(document.querySelectorAll("#example")).toHaveLength(1);
  expect(screen.getByRole("link", { name: /Quick scan without sign-in/ }).getAttribute("href")).toMatch(/^\/quick-scan\/?$/);
  const example = within(screen.getByRole("article"));
  expect(example.getByText("Example report")).toBeTruthy();
  expect(example.getByText("FROM python:latest")).toBeTruthy();
  expect(example.getByText("Recommendation")).toBeTruthy();
  expect(screen.getAllByRole("link", { name: "Start free" }).map(a => a.getAttribute("href")))
    .toEqual(["/login", "/login", "/login", "/login"]);
});

it("distinguishes available integrations from later integrations", () => {
  render(<Landing />);
  for (const [heading, item] of [
    ["Available now", "Public Git URL"],
    ["Coming later", "Azure"],
    ["Coming later", "GitLab"],
  ]) {
    const group = screen.getByRole("heading", { name: heading }).parentElement!;
    expect(within(group).getByRole("heading", { name: item })).toBeTruthy();
  }
  expect(screen.getByText(/public snapshot from GitHub, GitLab or Bitbucket/)).toBeTruthy();
});

it("filters product links locally and handles no matches", () => {
  render(<Landing />);
  // jsdom does not implement the native modal API.
  const dialog = screen.getAllByRole("dialog", { hidden: true })[0] as HTMLDialogElement;
  dialog.showModal = () => { dialog.open = true; };
  fireEvent.click(screen.getByRole("button", { name: "Search product information" }));
  const search = within(dialog);
  const field = search.getByRole("searchbox");
  fireEvent.change(field, { target: { value: "unknown tool" } });
  expect(search.getByRole("status").textContent).toContain("No matches");
  fireEvent.change(field, { target: { value: "jira" } });
  const result = search.getByRole("link", { name: "Jira" });
  expect(result.getAttribute("href")).toBe("/#jira");
  expect(document.getElementById("jira")).toBeTruthy();
});

it("shows free EUR pricing and lists only public canonical pages", async () => {
  const { default: Pricing, metadata } = await import("./pricing/page");
  const { default: sitemap } = await import("./sitemap");
  const { publicPageEntries } = await import("@/lib/publicPages");
  render(<Pricing />);
  expect(screen.getByText("Free during launch — bring your own AI key")).toBeTruthy();
  expect(screen.getAllByText(/EUR 0/).length).toBeTruthy();
  expect(metadata.alternates?.canonical).toBe("https://ai-software-modernizer.com/pricing/");
  // The sign-in page is public but kept out of the sitemap (noindex at the edge).
  const paths = sitemap().map(({ url }) => new URL(url).pathname);
  expect(paths).not.toContain("/login/");
  expect(paths).toEqual(publicPageEntries.map(({ path }) => path).filter((path) => path !== "/login/"));
});

it("uses the high contrast foreground on pressed guide labels", () => {
  render(<Landing />);
  const labels = document.querySelectorAll('a[href^="/guides/"] span.bg-pressed');
  expect(labels.length).toBeGreaterThan(0);
  labels.forEach(label => expect(label.classList.contains("text-fg")).toBe(true));
});

it("keeps the launch plan flat inside the pricing card, with no card inside a card", async () => {
  const { default: Pricing } = await import("./pricing/page");
  render(<Pricing />);
  for (const card of document.querySelectorAll(".panel")) {
    expect(card.className).not.toMatch(/rounded-2xl/);
    const boxes = [...card.querySelectorAll("*")].filter(el => /\bborder\b/.test(el.getAttribute("class") ?? "") && /\brounded/.test(el.getAttribute("class") ?? ""));
    expect(boxes.map(el => el.textContent?.slice(0, 30))).toEqual([]);
  }
  expect(screen.getByText("Launch plan")).toBeTruthy();
});

it.each(["privacy", "terms"])("uses the standard card radius on the %s page", async name => {
  const { default: Page } = await import(`./${name}/page`);
  render(<Page />);
  expect(document.querySelector("article.panel")?.className).not.toMatch(/rounded-2xl/);
});
