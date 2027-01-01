import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Explore from "./page";

vi.mock("@/lib/access", () => ({ useAccess: () => ({ can: () => false }) }));

it("links to available tools and lets people hide and restore first steps", () => {
  render(<Explore />);
  expect(screen.queryByText("Audit log")).toBeNull();
  expect(screen.getByRole("link", { name: /^AI provider/ }).getAttribute("href")).toBe("/app/settings/ai-provider");
  expect(document.querySelector("[data-page-head] [data-art=explore]")).toBeTruthy();
  fireEvent.click(screen.getByText("Hide first steps"));
  expect(screen.queryByText("Start a project")).toBeNull();
  fireEvent.click(screen.getByText("Show first steps"));
  expect(screen.getByText("Start a project").getAttribute("href")).toBe("/app/get-started");
});
