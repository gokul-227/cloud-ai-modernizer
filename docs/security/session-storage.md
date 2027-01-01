# Where the browser keeps sign-in state

The web app is a static export (no Node server) that calls the API with an `Authorization: Bearer`
header. This page records what the browser stores, why, and what it would take to store less.

## What is stored

| Item | Where | Lifetime | Readable by page scripts |
|---|---|---|---|
| Access token (WorkOS, or the demo/dev token) | `localStorage["acf.token"]` | WorkOS: minutes (set by WorkOS); demo/dev: `ACF_ACCESS_TOKEN_TTL_SECONDS` (default 1 hour) | yes |
| WorkOS refresh token | cookie `acf_refresh`: `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth/workos; Max-Age=30 days` | until renewed, signed out or 30 days | **no** |
| "This session can be renewed" flag | `localStorage["acf.refresh"] = "cookie"` | until sign-out | yes (holds no secret) |
| Selected organization id | `localStorage["acf.org"]` | until changed | yes (not a secret) |
| OAuth PKCE verifier during sign-in | `sessionStorage["acf.oauth.<state>"]` | one sign-in, one tab | yes (single use, useless without the code) |

API keys are never stored by the browser: they are shown once and used by scripts and CI outside it.

## The trade-off

- **Refresh token in an HttpOnly cookie (done).** It is the long-lived credential: anyone holding it can
  mint new access tokens for weeks. Page scripts, browser extensions that read storage, and any injected
  script cannot read it. The cookie is only sent to the WorkOS sign-in routes under `/api/v1/auth/workos` (path scope), never to a
  page, and never cross-site (`SameSite=Strict`). `/refresh` and `/logout` also refuse a request whose
  `Origin` is not one of our own sites, so no other site can use the cookie even in a browser that ignores
  SameSite. The token never appears in a response body (the `refresh_token` field is always `null`).
- **Access token stays in `localStorage` (kept).** Moving it into a cookie would make every API call
  cookie-authenticated, which needs CSRF protection on every state-changing route, breaks the
  "Authorization header only" model that API keys, the MCP endpoint and the GitHub import share, and
  changes CORS for every caller. The access token is short-lived, so a stolen copy expires quickly and
  cannot be renewed without the cookie. Its exposure is limited by the strict Content-Security-Policy:
  no inline script runs unless its hash was produced at build time (see `apps/web/scripts/csp-hashes.mjs`
  and `docs/deploy/edge-cache.md`).
- **What an injected script could still do.** While it runs in an open tab it can call the API as the
  user (true of any design, cookies included) and read the current access token. It cannot take the
  refresh token away with it.

## Sign-out

`session.logout()` always calls `/api/v1/auth/workos/logout` when the session was renewable, even if the
access token has expired or renewal fails; the answer removes the cookie in every case (401 included),
and the WorkOS session is revoked when the access token is still valid. Local storage is cleared even
when the network is down.

## Upgrading from the previous release

Sessions created before this change kept the refresh token in `localStorage["acf.refresh"]`. On its
first renewal the browser sends that token once in the body; the API renews it, returns the new one only
as the cookie, and the browser replaces the stored token with the `"cookie"` flag. A tab still running
the previous release receives `refresh_token: null` and keeps renewing through the cookie.

## Local development and tests

Over plain `http://` (local development, the browser suite) the cookie is set without `Secure`; every
other flag stays. The API's CORS already allows credentials for the listed origins, and the web client
sends `credentials: "include"` on the auth routes only. Tests: `apps/api/tests/test_session_cookie.py`,
`apps/web/src/lib/api.test.ts`.
