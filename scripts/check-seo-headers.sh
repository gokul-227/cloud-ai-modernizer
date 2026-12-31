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
mkdir "$root/app" "$root/staff"
for file in index.html 404.html app/index.html staff/index.html; do echo test > "$root/$file"; done
container=$(docker run --rm -d --network none -v "$PWD/infra/compose/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$root:/srv:ro" caddy:2-alpine)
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
