# GitHub App

Status: registered and read-only (`https://github.com/apps/ai-software-modernizer`).

## What customers get
Install the app on selected repositories, then review private code from a project. Permissions: contents read, metadata read. Event: push. The app cannot change code, issues or pull requests.

Pull-request reviews are implemented but stay off (`ACF_GITHUB_PULL_REQUESTS=false`). Switching them on needs an app registration with write permission on pull requests, which every customer must approve again.

## Settings
`ACF_GITHUB_APP_ID`, `ACF_GITHUB_APP_SLUG`, `ACF_GITHUB_PRIVATE_KEY` (one line, `\n` for each line break), `ACF_GITHUB_WEBHOOK_SECRET`, `ACF_GITHUB_CLIENT_ID`, `ACF_GITHUB_CLIENT_SECRET`. All of them must be set before the hub shows GitHub as Available.

At GitHub: redirect URI `https://<domain>/api/v1/integrations/github/callback`, "Request user authorization (OAuth) during installation" on, webhook `https://<domain>/webhooks/github`.

## Security
- The installing person signs in at GitHub during the installation. Their one-time code must show that they can see every repository of the installation, otherwise nothing is connected. The user token is used once and never stored.
- An installation belongs to exactly one organization; the install callback uses a signed, 15-minute state bound to org + user and re-checks membership.
- Installation tokens are minted per request (1 h validity) and never stored; only the installation id is.
- Webhooks are HMAC-SHA256 verified; unknown installations are ignored.
- Snapshots are limited to repositories the customer selected in the installation.
