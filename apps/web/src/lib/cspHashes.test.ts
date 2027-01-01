import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generate, inlineScripts, pathPattern, scriptSrc } from "../../scripts/csp-hashes.mjs";

const sha = (s: string) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("build-time script hashes (F078)", () => {
  it("hashes only inline scripts a browser would run", () => {
    const html = `<head><script>theme()</script><script src="/_next/static/a.js" async></script>
      <script type="application/ld+json">{"@type":"Organization"}</script><script type="module">m()</script>
      <script id="_R_">self.__next_f.push([1,"é"])</script></head>`;
    expect(inlineScripts(html)).toEqual(["theme()", "m()", 'self.__next_f.push([1,"é"])']);
    const src: string = scriptSrc(html);
    expect(src.startsWith("'self' https://static.cloudflareinsights.com ")).toBe(true);
    expect(src).toContain(sha('self.__next_f.push([1,"é"])'));
    expect(src).not.toContain("unsafe-inline");
    expect(src).not.toContain(sha('{"@type":"Organization"}'));
  });

  it("lists each hash once", () => {
    expect(scriptSrc("<script>a()</script><script>a()</script>").match(/sha256/g)).toHaveLength(1);
  });

  it("maps exported files to the request paths that serve them", () => {
    const re = (file: string) => new RegExp((pathPattern(file) as string).slice(1));
    expect(["/", "/index.html"].every((p) => re("index.html").test(p))).toBe(true);
    expect(["/pricing", "/pricing/", "/pricing/index.html"].every((p) => re("pricing/index.html").test(p))).toBe(true);
    expect(re("pricing/index.html").test("/pricing/x")).toBe(false);
    expect(re("guides/a.b/index.html").test("/guides/aXb/")).toBe(false);
    expect(re("404.html").test("/404.html")).toBe(true);
  });

  it("writes the Caddy map and the test-server map for every page", () => {
    const root = mkdtempSync(join(tmpdir(), "csp-"));
    dirs.push(root);
    mkdirSync(join(root, "out", "pricing"), { recursive: true });
    writeFileSync(join(root, "out", "index.html"), "<script>home()</script>");
    writeFileSync(join(root, "out", "pricing", "index.html"), "<script>price()</script>");
    generate(join(root, "out"), join(root, "csp"));
    const pages = JSON.parse(readFileSync(join(root, "csp", "pages.json"), "utf8"));
    expect(Object.keys(pages)).toEqual(["index.html", "pricing/index.html"]);
    expect(pages["pricing/index.html"]).toContain(sha("price()"));
    expect(pages["pricing/index.html"]).not.toContain(sha("home()"));
    const caddy = readFileSync(join(root, "csp", "pages.caddy"), "utf8");
    expect(caddy).toContain(`~^/pricing(?:/|/index\\.html)?$ "'self' https://static.cloudflareinsights.com ${sha("price()")}"`);
  });
});
