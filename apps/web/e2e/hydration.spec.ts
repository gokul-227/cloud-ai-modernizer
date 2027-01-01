import { expect, test } from "@playwright/test";
import { publicPageEntries } from "../src/lib/publicPages";
import { cspViolations } from "./csp";

for (const { path } of publicPageEntries) {
  test(`hydrates ${path} across New Year`, async ({ page }) => {
    const errors: string[] = [];
    const violations = cspViolations(page);
    const capture = (message: string) => {
      if (/hydrat|#418|did not match/i.test(message)) errors.push(message);
    };
    page.on("pageerror", error => capture(error.message));
    page.on("console", message => capture(message.text()));
    await page.clock.setFixedTime(new Date("2040-01-02"));
    expect((await page.goto(path, { waitUntil: "networkidle" }))?.ok()).toBe(true);
    expect(errors).toEqual([]);
    expect(violations).toEqual([]);
  });
}

test("the page policy allows no inline script it did not ship", async ({ page }) => {
  const violations = cspViolations(page);
  const response = await page.goto("/pricing/", { waitUntil: "networkidle" });
  const policy = response?.headers()["content-security-policy"] ?? "";
  const scriptSrc = /script-src ([^;]*)/.exec(policy)?.[1] ?? "";
  expect(scriptSrc).toContain("'sha256-");
  expect(scriptSrc).not.toContain("unsafe-inline");
  // The page itself hydrated (its own inline scripts ran) ...
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(violations).toEqual([]);
  // ... but a script injected later is refused.
  const ran = await page.evaluate(() => {
    const s = document.createElement("script");
    s.textContent = "window.__injected = true";
    document.body.append(s);
    return (window as unknown as { __injected?: boolean }).__injected === true;
  });
  expect(ran).toBe(false);
  await expect.poll(() => violations.length).toBeGreaterThan(0);
});

for (const path of ["/contact/", "/login/"]) {
  test(`footer links fit mobile touch targets on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const links = page.locator("footer :is(nav, li) a");
    await expect(links.first()).toBeVisible();
    const small = await links.evaluateAll((items) => items.filter((item) => {
      const { width, height } = item.getBoundingClientRect();
      return width < 44 || height < 44;
    }).map((item) => item.textContent));
    expect(small).toEqual([]);
  });
}
