import { expect, test } from "@playwright/test";
import { publicPageEntries } from "../src/lib/publicPages";

for (const { path } of publicPageEntries) {
  test(`hydrates ${path} across New Year`, async ({ page }) => {
    const errors: string[] = [];
    const capture = (message: string) => {
      if (/hydrat|#418|did not match/i.test(message)) errors.push(message);
    };
    page.on("pageerror", error => capture(error.message));
    page.on("console", message => capture(message.text()));
    await page.clock.setFixedTime(new Date("2040-01-02"));
    expect((await page.goto(path, { waitUntil: "networkidle" }))?.ok()).toBe(true);
    expect(errors).toEqual([]);
  });
}
