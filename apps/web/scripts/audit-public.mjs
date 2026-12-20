// Run with node scripts/audit-public.mjs after a static build. No network or browser required.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import assert from "node:assert/strict";

const output = process.argv[2] ?? "out";
const read = file => readFileSync(join(output, file));
const sitemap = new JSDOM(read("sitemap.xml"), { contentType: "application/xml" });
const pages = new Map();
for (const loc of sitemap.window.document.querySelectorAll("loc")) {
  const url = new URL(loc.textContent);
  const dom = new JSDOM(read(url.pathname + "index.html"), { url });
  pages.set(url.pathname, dom.window.document);
}
assert.ok(pages.has("/quick-scan/"));
const styles = [...pages.get("/").querySelectorAll('link[rel="stylesheet"]')]
  .map(link => read(new URL(link.href).pathname).toString()).join("");
assert.ok(!styles.includes("@apply"), "Unprocessed Tailwind CSS");
for (const name of ["panel", "round-control", "action", "soft"]) {
  assert.ok(styles.includes("." + name + "{"), "Missing compiled class " + name);
}
const images = new Set();
const problems = [];
for (const [path, doc] of pages) {
  function check(condition, message) {
    if (!condition) problems.push(path + " " + message);
  }
  const ids = [...doc.querySelectorAll("[id]")].map(node => node.id);
  for (const id of ids) check(ids.indexOf(id) === ids.lastIndexOf(id), "duplicate ID " + id);
  check(doc.querySelectorAll("h1").length === 1, "expected one h1");
  check(doc.querySelector('link[rel="canonical"]')?.href === doc.URL, "canonical mismatch");
  check(doc.title && doc.title.length <= 60, "title length");
  check(doc.querySelector('meta[name="description"]')?.content, "missing description");
  check(!doc.querySelector('meta[name="robots"]')?.content.includes("noindex"), "noindex");
  for (const prop of ["title", "description", "image", "url"]) {
    check(doc.querySelector(`meta[property="og:${prop}"]`)?.content, "missing og:" + prop);
  }
  check(doc.querySelector('meta[property="og:url"]')?.content === doc.URL, "Open Graph URL mismatch");
  const image = new URL(doc.querySelector('meta[property="og:image"]').content);
  check(image.origin === doc.location.origin && !images.has(image.href), "unexpected or repeated share image");
  images.add(image.href);
  const png = read(image.pathname);
  check(png.toString("ascii", 1, 4) === "PNG" && png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630, "invalid image");
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) JSON.parse(script.textContent);
  for (const link of doc.links) {
    const target = new URL(link.href);
    if (target.protocol === "mailto:") continue; // Existing contact links.
    check(["http:", "https:"].includes(target.protocol), "unexpected protocol");
    if (target.origin !== doc.location.origin) continue;
    const destination = pages.get(target.pathname);
    check(destination, "unlisted link " + target.pathname);
    if (target.hash) check(destination?.getElementById(target.hash.slice(1)), "missing anchor " + target.hash);
  }
}
assert.deepEqual([...new Set(problems)], []);
process.stdout.write(`Verified ${pages.size} public pages and ${images.size} PNG cards.\n`);
