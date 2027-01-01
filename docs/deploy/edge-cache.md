# Edge cache (Cloudflare) for the public site

The static export is served by Caddy (`infra/compose/Caddyfile`). Caddy labels every response so that a
shared cache can only ever keep content that is the same for every visitor.

| What | Paths | Cache-Control |
|---|---|---|
| Hashed build files | `/_next/static/*` (main host) | `public, max-age=31536000, immutable` |
| Public pages and files | everything else on the main host that is not listed below (home, pricing, guides, legal, `robots.txt`, `sitemap.xml`, icons) | `public, max-age=0, s-maxage=300, stale-while-revalidate=86400` |
| App, staff, sign-in, invitation and onboarding pages | `/app`, `/staff`, `/admin`, `/accept`, `/login`, `/select`, `/onboarding` (and below) | `private, no-store` |
| Staff host | everything on `admin.ai-software-modernizer.com` | `private, no-store` |
| API and API docs | `/api/*`, `/mcp`, `/health/*`, `/webhooks/*`, `/oidc/*`, `/docs`, `/openapi.json` | `no-store` or `private, no-store` (set by the API; the API replaces any `public` value) |
| Errors, not-found page | any | `no-store` |

Browsers always revalidate public pages (`max-age=0`), so a signed-in visitor never sees an old page from
their own cache. The exported pages hold no session data: sign-in state lives only in the browser and is
sent to the API, which is never cached.

Checks: `scripts/check-seo-headers.sh` (runs the real Caddyfile in Docker and fails if an app, sign-in,
staff or API path is ever marked `public`) and `apps/api/tests/test_cache_headers.py`.

## Cloudflare rule the coordinator adds

Cloudflare does not cache HTML unless a Cache Rule says so. Without the rule below the headers are
harmless: only the hashed build files are cached, as today.

Dashboard: zone `ai-software-modernizer.com` -> Caching -> Cache Rules -> Create rule.

- Rule name: `ASM public pages`
- When incoming requests match (custom filter expression):

  ```
  (http.host eq "ai-software-modernizer.com"
   and not starts_with(http.request.uri.path, "/api/")
   and not starts_with(http.request.uri.path, "/app")
   and not starts_with(http.request.uri.path, "/staff")
   and not starts_with(http.request.uri.path, "/admin")
   and not starts_with(http.request.uri.path, "/accept")
   and not starts_with(http.request.uri.path, "/login")
   and not starts_with(http.request.uri.path, "/select")
   and not starts_with(http.request.uri.path, "/onboarding")
   and not starts_with(http.request.uri.path, "/mcp")
   and not starts_with(http.request.uri.path, "/health")
   and not starts_with(http.request.uri.path, "/webhooks/")
   and not starts_with(http.request.uri.path, "/oidc/")
   and not starts_with(http.request.uri.path, "/docs")
   and http.request.uri.path ne "/openapi.json")
  ```

- Then: Cache eligibility = **Eligible for cache**; Edge TTL = **Use cache-control header if present,
  bypass cache if not**; Browser TTL = **Respect origin TTL**; Serve stale content while revalidating =
  on. Leave "Cache deception armor" on.
- Do not add a rule for `admin.ai-software-modernizer.com`.

The path list is a second lock: even if a path were missing from it, Caddy and the API send `no-store`
for it and Cloudflare respects that.

## After every deploy or rollback

`scripts/deploy-vm.sh` and `scripts/rollback-vm.sh` call `scripts/purge-edge.sh`, which purges the zone
when `ACF_CF_ZONE_ID` and `ACF_CF_PURGE_TOKEN` are set in the deploying shell (a Cloudflare API token
limited to *Zone > Cache Purge* for this zone, kept in Infisical, never in git). Without them it prints a
reminder: purge by hand (Caching -> Configuration -> Purge Everything). Without a purge a visitor may get
a page up to five minutes old whose build files were replaced by the deploy.

## Verify after enabling the rule

```
curl -sI https://ai-software-modernizer.com/pricing/ | grep -i -E 'cache-control|cf-cache-status'
curl -sI https://ai-software-modernizer.com/app/ | grep -i -E 'cache-control|cf-cache-status'
curl -sI https://ai-software-modernizer.com/health/ready | grep -i -E 'cache-control|cf-cache-status'
```

The second request for `/pricing/` should show `cf-cache-status: HIT`; `/app/` and the API must show
`BYPASS` or `DYNAMIC` and `no-store`.

## Content-Security-Policy for scripts

Pages allow no inline script except the ones they were built with: `npm run build` runs
`apps/web/scripts/csp-hashes.mjs`, which hashes every inline script in each exported page and writes
`apps/web/csp/pages.caddy` (copied into the Caddy image as `/etc/caddy/csp/`). Caddy looks the page up and
sends `script-src 'self' https://static.cloudflareinsights.com 'sha256-…'` for it; pages without an
entry get no inline scripts at all. There is no `'unsafe-inline'` for scripts.

Keep these Cloudflare features **off** for the zone, because they rewrite or add inline scripts after the
build and the browser would block them: Rocket Loader, Auto Minify (HTML/JS), Zaraz, and any HTML
injection other than Web Analytics (its beacon is an external script from the allowed host).
The browser suite (`apps/web/e2e/run.sh`) serves the same policy and fails on any violation.
