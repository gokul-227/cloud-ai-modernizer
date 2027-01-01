import type { Page } from "@playwright/test";

// F078: collect every Content-Security-Policy violation the browser reports on this page.
export function cspViolations(page: Page): string[] {
  const found: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to (execute|load|apply|evaluate)/i.test(m.text())) found.push(`${page.url()}: ${m.text()}`);
  });
  return found;
}
