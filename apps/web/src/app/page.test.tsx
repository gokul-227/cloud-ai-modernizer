import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import Landing from "./page";

afterEach(cleanup);

it("labels the report as an example and sends both review actions to sign-in", () => {
  render(<Landing />);
  const example = within(screen.getByRole("article"));
  expect(example.getByText("Example report")).toBeTruthy();
  expect(example.getByText("FROM python:latest")).toBeTruthy();
  expect(example.getByText("Recommendation")).toBeTruthy();
  expect(screen.getAllByRole("link", { name: "Start a review" }).map(a => a.getAttribute("href")))
    .toEqual(["/login", "/login"]);
});

it("distinguishes public imports from planned and unverified connections", () => {
  render(<Landing />);
  for (const [heading, item] of [
    ["Available now", "Public Git URL"],
    ["Needs setup and verification", "Azure"],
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
  const dialog = screen.getByRole("dialog", { hidden: true }) as HTMLDialogElement;
  dialog.showModal = () => { dialog.open = true; };
  fireEvent.click(screen.getByRole("button", { name: "Search product information" }));
  const search = within(screen.getByRole("dialog"));
  const field = search.getByRole("searchbox");
  fireEvent.change(field, { target: { value: "unknown tool" } });
  expect(search.getByRole("status").textContent).toContain("No matches");
  fireEvent.change(field, { target: { value: "jira" } });
  const result = search.getByRole("link", { name: "Jira" });
  expect(result.getAttribute("href")).toBe("/#jira");
  expect(document.getElementById("jira")).toBeTruthy();
});
