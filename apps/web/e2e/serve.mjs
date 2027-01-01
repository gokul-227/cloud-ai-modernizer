// Minimal static server for the Next.js export (out/): directory paths serve index.html, like the CDN does.
// HTML pages get the production Content-Security-Policy from infra/compose/Caddyfile with the page's own
// inline script hashes (csp/pages.json, written by scripts/csp-hashes.mjs), so the browser suite runs under
// the policy visitors get (F078).
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(process.argv[2] ?? "out");
const port = Number(process.argv[3] ?? 3100);
const here = dirname(fileURLToPath(import.meta.url));
const caddyfile = readFileSync(resolve(here, "../../../infra/compose/Caddyfile"), "utf8");
const policy = /header Content-Security-Policy "([^"]+)"/.exec(caddyfile)?.[1];
const fallback = /default "([^"]+)"/.exec(caddyfile.slice(caddyfile.indexOf("map {path} {acf_script_src}")))?.[1];
const pagesFile = join(dirname(root), "csp", "pages.json");
const pages = existsSync(pagesFile) ? JSON.parse(readFileSync(pagesFile, "utf8")) : {};
if (!policy || !fallback) throw new Error("Content-Security-Policy not found in the Caddyfile");
if (!Object.keys(pages).length) console.warn("csp/pages.json missing: inline scripts will be blocked");
// The API runs on another origin in the browser suite (in production it is same-origin, so 'self' covers it).
const api = process.env.E2E_API_ORIGIN;
const cspFor = (file) => {
  let p = policy.replace("{acf_script_src}", pages[relative(root, file).split(sep).join("/")] ?? fallback);
  if (api) p = p.replace("connect-src 'self'", `connect-src 'self' ${api}`);
  return p;
};
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain", ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2", ".xml": "application/xml" };

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  let file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  else if (!existsSync(file) && existsSync(file + ".html")) file += ".html";
  if (!existsSync(file)) { res.writeHead(404, { "content-type": "text/plain" }).end("not found"); return; }
  const headers = { "content-type": types[extname(file)] ?? "application/octet-stream" };
  if (extname(file) === ".html") headers["content-security-policy"] = cspFor(file);
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
