#!/bin/sh
# Exercise the real edge against a small static fixture, with no external upstream.
set -eu
root=$(mktemp -d)
container=""
cleanup() {
  if [ -n "$container" ]; then docker stop "$container" >/dev/null; fi
  rm -rf "$root"
}
trap cleanup EXIT
mkdir -p "$root/app" "$root/staff" "$root/login" "$root/accept" "$root/select" "$root/onboarding" "$root/pricing" "$root/_next/static/chunks"
for file in index.html 404.html app/index.html app/index.txt staff/index.html login/index.html accept/index.html select/index.html \
  onboarding/index.html pricing/index.html robots.txt _next/static/chunks/a1.js; do echo test > "$root/$file"; done
# Build-time inline script hashes (apps/web/scripts/csp-hashes.mjs) for two pages.
mkdir "$root/csp"
printf '%s\n' "~^/pricing(?:/|/index\\.html)?\$ \"'self' https://static.cloudflareinsights.com 'sha256-pricing='\"" \
  "~^/404\\.html\$ \"'self' https://static.cloudflareinsights.com 'sha256-notfound='\"" > "$root/csp/pages.caddy"
container=$(docker run --rm -d --network none -v "$PWD/infra/compose/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$root/csp:/etc/caddy/csp:ro" -v "$root:/srv:ro" caddy:2-alpine)
request() {
  printf 'GET %s HTTP/1.1\r\nHost: %s\r\nConnection: close\r\n\r\n' "$2" "$1" | docker exec -i "$container" nc localhost 80
}
sleep 1
for path in /app/ /staff/ /login/ /select /docs /api/test /signup /onboarding/; do
  request ai-software-modernizer.com "$path" | grep -iq 'X-Robots-Tag: noindex' || { echo "Missing noindex $path"; exit 1; }
done
for path in / /staff/ /robots.txt /missing; do
  request admin.ai-software-modernizer.com "$path" | grep -iq 'X-Robots-Tag: noindex' || exit 1
done
request admin.ai-software-modernizer.com /robots.txt | grep -q 'Disallow: /'
request ai-software-modernizer.com /signup | grep -q '301'
home=$(request ai-software-modernizer.com /)
echo "$home" | grep -q '200 OK'
if echo "$home" | grep -qi noindex; then exit 1; fi

# F064: a shared cache may keep public pages and hashed build files, never app, sign-in, staff or API answers.
cache() { request "$1" "$2" | tr -d '\r' | grep -i '^Cache-Control:' | cut -d' ' -f2-; }
for path in / /pricing/ /robots.txt; do
  cache ai-software-modernizer.com "$path" | grep -q 's-maxage=300, stale-while-revalidate' || { echo "Public page not cacheable $path"; exit 1; }
done
cache ai-software-modernizer.com /_next/static/chunks/a1.js | grep -q 'immutable' || { echo "Build file not immutable"; exit 1; }
for path in /app/ /app/index.txt /staff/ /login/ /accept/ /select/ /onboarding/ /missing /api/test /health/ready; do
  value=$(cache ai-software-modernizer.com "$path")
  case "$value" in *public*|*s-maxage*|*immutable*) echo "Private path cacheable $path: $value"; exit 1;; esac
  case "$path" in /api/*|/health/*) ;; *) echo "$value" | grep -q 'no-store' || { echo "Missing no-store $path"; exit 1; };; esac
done
for path in / /staff/ /pricing/ /_next/static/chunks/a1.js /missing; do
  value=$(cache admin.ai-software-modernizer.com "$path")
  case "$value" in *public*|*s-maxage*|*immutable*) echo "Staff host cacheable $path: $value"; exit 1;; esac
done

# F078: script-src never allows every inline script; each page allows only its own hashes.
csp() { request ai-software-modernizer.com "$1" | tr -d '\r' | grep -i '^Content-Security-Policy:' | sed 's/.*script-src \([^;]*\);.*/\1/'; }
for path in / /pricing/ /missing /app/; do
  value=$(csp "$path")
  [ -n "$value" ] || { echo "Missing CSP $path"; exit 1; }
  case "$value" in *unsafe-inline*) echo "unsafe-inline scripts allowed on $path"; exit 1;; esac
done
csp /pricing/ | grep -q "'sha256-pricing='" || { echo "Page hashes not served"; exit 1; }
csp /pricing | grep -q "'sha256-pricing='" || { echo "Page hashes not served without slash"; exit 1; }
csp /missing | grep -q "'sha256-notfound='" || { echo "Not-found page hashes not served"; exit 1; }
if csp / | grep -q sha256; then echo "Unlisted page got another page's hashes"; exit 1; fi
request ai-software-modernizer.com /missing | grep -q '404' || { echo "Missing page is not a 404"; exit 1; }
echo "edge headers ok"
