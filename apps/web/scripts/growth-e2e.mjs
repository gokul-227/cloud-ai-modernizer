// Run against a local static export with Playwright available on NODE_PATH.
// Every request is intercepted. No external login, email, review or live API.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = resolve(process.argv[2] ?? "out");
const host = "https://growth.test";
const paths = [...readFileSync(resolve(root, "sitemap.xml"), "utf8").matchAll(/<loc>(.*?)<\/loc>/g)]
  .map(match => new URL(match[1]).pathname);
assert.ok(paths.includes("/quick-scan/"));
const browser = await chromium.launch();
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 }, permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    const errors = [];
    const marker = crypto.randomUUID();
    let leaked = false;
    let accepted = false;
    const invitation = crypto.randomUUID();
    page.on("pageerror", error => errors.push(error.name));
    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if ((url.href + (request.postData() ?? "")).includes(marker)) leaked = true;
      if (url.pathname.startsWith("/api/v1/")) {
        const headers = { "access-control-allow-origin": host, "access-control-allow-headers": "*" };
        if (request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
        const replies = {
          "/api/v1/auth/config": { mode: "dev" },
          "/api/v1/auth/dev-token": { access_token: crypto.randomUUID() },
          "/api/v1/me": { id: "reader", display_name: "Reader", memberships: [{ organization: { id: "team", name: "Team" }, role_key: "read_only" }] },
          "/api/v1/members": [], "/api/v1/integrations": [], "/api/v1/roles": [],
          "/api/v1/review-capabilities": { platform_fallback: false, ai_providers: [] },
        };
        if (url.pathname === "/api/v1/invitations/accept") {
          accepted = request.postDataJSON().token === invitation && !!request.headers().authorization;
          return route.fulfill({ headers, status: accepted ? 200 : 403, json: { organization_id: "team" } });
        }
        return route.fulfill({ headers, json: replies[url.pathname] ?? { items: [], next_cursor: null } });
      }
      if (url.origin !== host || request.method() !== "GET") return route.abort();
      const file = resolve(root, "." + url.pathname + (url.pathname.endsWith("/") ? "index.html" : ""));
      if (!file.startsWith(root + sep) || !existsSync(file)) return route.fulfill({ status: 404 });
      return route.fulfill({ path: file, ...(file.endsWith(".txt") ? { contentType: "text/x-component" } : {}) });
    });
    for (const theme of ["light", "dark"]) {
      await page.addInitScript(choice => localStorage.setItem("acf.theme", choice), theme);
      for (const path of paths) {
        await page.goto(host + path, { waitUntil: "load" });
        await page.evaluate(dark => document.documentElement.classList.toggle("dark", dark), theme === "dark");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + " overflow at " + width);
      }
    }
    await page.goto(host + "/quick-scan/");
    await page.getByLabel("Paste code or a manifest").fill("print " + marker);
    await page.getByLabel(/choose local text files/).setInputFiles({
      name: marker + ".js", mimeType: "text/plain", buffer: Buffer.from("$.ajax()"),
    });
    await page.getByText("Scan locally").click();
    await page.getByText("Copy summary").click();
    await page.getByText("Summary copied.").waitFor();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /1 high, 1 medium, 0 info/);
    assert.ok(!copied.includes(marker));
    await page.getByLabel(/choose local text files/).setInputFiles([
      { name: "package.json", mimeType: "application/json", buffer: Buffer.from("{") },
      { name: marker + ".js", mimeType: "text/plain", buffer: Buffer.from("$.ajax()") },
    ]);
    await page.getByText("Scan locally").click();
    await page.getByText(/Invalid package.json/).waitFor();
    await page.getByText("Copy summary").click();
    await page.getByText("Summary copied.").waitFor();
    const partial = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(partial, /Partial scan · 1 high, 1 medium, 0 info/);
    assert.ok(!partial.includes(marker));
    await page.getByRole("link", { name: /Run a full AI review/ }).click();
    await page.waitForURL(host + "/login/");
    assert.equal(leaked, false);
    await page.goto(host + "/accept/#token=" + invitation);
    await page.getByRole("main").getByRole("link", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Work email").fill("reader@example.org");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Accept invitation" }).waitFor();
    assert.equal(accepted, false);
    await page.getByRole("button", { name: "Accept invitation" }).click();
    await page.waitForURL(host + "/app/dashboard/");
    assert.equal(accepted, true);
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
}
