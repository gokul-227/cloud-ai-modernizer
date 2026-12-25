import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import Impressum, { metadata } from "./page";
import Legal, { metadata as legalMetadata } from "../legal/page";
import { PublicShell } from "@/components/public/PublicShell";

afterEach(cleanup);

it("names the operator and the contact email only", () => {
  const { container } = render(<Impressum />);
  expect(screen.getByRole("heading", { level: 1, name: "Contact and legal notice" })).toBeTruthy();
  expect(screen.getAllByText("AI Software Modernizer").length).toBeGreaterThan(0);
  const article = container.querySelector("article")!;
  expect(article.querySelector('a[href="mailto:contact@ai-software-modernizer.com"]')).toBeTruthy();
  expect([...article.querySelectorAll('a[href^="mailto:"]')].every((a) => a.getAttribute("href") === "mailto:contact@ai-software-modernizer.com")).toBe(true);
  expect(article.textContent).not.toMatch(/\+?\d[\d ()-]{7,}\d|Street|Straße|Str\./);
  expect(metadata.alternates?.canonical).toBe("https://ai-software-modernizer.com/impressum/");
});

it("keeps the older legal notice address with the same content", () => {
  render(<Legal />);
  expect(screen.getByRole("heading", { level: 1, name: "Contact and legal notice" })).toBeTruthy();
  expect(legalMetadata.alternates?.canonical).toBe("https://ai-software-modernizer.com/impressum/");
});

it("links the imprint and security.txt from the footer", () => {
  const { container } = render(<PublicShell><p>Body</p></PublicShell>);
  const footer = [...container.querySelectorAll("footer")].at(-1)!;
  expect(footer.querySelector('a[href^="/impressum"]')).toBeTruthy();
  expect(footer.querySelector('a[href="/.well-known/security.txt"]')).toBeTruthy();
  expect(footer.querySelector('a[href="https://admin.ai-software-modernizer.com/status"]')?.textContent).toBe("Service status");
});

it("links the service status from the compact footer too", () => {
  const { container } = render(<PublicShell compact><p>Body</p></PublicShell>);
  const footer = [...container.querySelectorAll("footer")].at(-1)!;
  expect(footer.querySelector('a[href="https://admin.ai-software-modernizer.com/status"]')).toBeTruthy();
});

it("publishes an RFC 9116 security.txt that has not expired", () => {
  const text = readFileSync(join(process.cwd(), "public/.well-known/security.txt"), "utf8");
  const fields = Object.fromEntries(text.trim().split("\n").map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1).trim()]));
  expect(fields.Contact).toBe("mailto:contact@ai-software-modernizer.com");
  expect(fields["Preferred-Languages"]).toBe("en");
  expect(fields.Canonical).toBe("https://ai-software-modernizer.com/.well-known/security.txt");
  const expires = new Date(fields.Expires);
  expect(expires.getTime()).toBeGreaterThan(Date.now());
  // RFC 9116 recommends less than a year ahead from when it was written.
  expect(expires.getTime() - new Date("2026-12-24T00:00:00Z").getTime()).toBeLessThanOrEqual(366 * 864e5);
});
