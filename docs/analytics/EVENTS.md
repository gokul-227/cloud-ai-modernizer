# Product analytics: event taxonomy

One taxonomy for the API, the web app, the staff Growth screen and PostHog. Names are `object_action`,
snake_case. The source of truth is `EVENT_PROPERTIES` in `apps/api/src/acf/domains/analytics/service.py`;
the browser copy is `apps/web/src/lib/analytics-taxonomy.json`, and a test fails when the two differ
(`apps/api/tests/test_analytics_taxonomy.py`).

## Privacy rules (enforced in code)

- **Allow-list per event.** A property not listed for its event is dropped before storage or forwarding.
  Values must be booleans, numbers from 0 to 1,000,000 or short lowercase tokens (`[a-z0-9_.-]`, at most 40
  characters); keys with a closed vocabulary (`page`, `referrer`, `method`, `step`, `feature`, `area`,
  `channel`, `days_since_signup`) accept only listed values. So no names, emails, code, documents,
  prompts, findings or typed search words can pass. A test scans every call site in `src/` and fails on a
  property outside the list.
- **State changes are recorded by the API** in the transaction of the action (an action that rolls back
  leaves no event), mostly by mapping audit events (`_FROM_AUDIT`). The browser can only send the
  interaction events below (`POST /api/v1/analytics/events` signed in, `POST /api/v1/analytics/visit`
  signed out, anonymous events only); anything else is answered 422, so funnels cannot be inflated.
- **Signed-out visitors:** no cookie, no id, no URL. One `landing_viewed` per browser tab session with the
  page category and referrer type only.
- **DNT / Global Privacy Control:** the browser sends nothing and keeps no attribution; the API stores no
  client event for such a request and forwards nothing about it to PostHog (`analytics/context.py`).
  State changes are still counted in the product's own table, without PostHog.
- **PostHog EU** (`ACF_POSTHOG_KEY`, unset → off, no errors): server-side only, after commit,
  fire-and-forget (`ACF_POSTHOG_TIMEOUT_SECONDS`, default 2), GeoIP off, no replay, no autocapture. The
  person id is `HMAC-SHA256(ACF_ANALYTICS_ID_SALT, "user:<id>")` truncated to 32 hex characters; the
  organization is sent the same way. Without the salt, or for events without a person, no person profile
  is made and the id is random.
- **Account deletion** keeps a person's events only as anonymous counts (`acf.forget_product_events`).

## Attribution

`apps/web/src/lib/attribution.ts` keeps the first-touch `utm_source`, `utm_medium`, `utm_campaign`,
`utm_content` and `ref` of the landing URL in `sessionStorage` (never a cookie; `utm_term` is never kept).
It is sent once, in the `X-ASM-Attribution` header of the sign-in request that may create the account
(`/api/v1/auth/workos/callback`, `/magic-auth/verify`), then cleared. The API attaches it to
`signup_completed` only; `ref` becomes `referred: true` plus a `referral_attributed{code}` event.

## Events

Interactions (browser):

| Event | Properties | When |
| --- | --- | --- |
| `landing_viewed` | `page`, `referrer` | first public page of a tab session (anonymous) |
| `signup_started` | `method` | email code requested or a sign-in provider chosen (sign-in and sign-up share the form) |
| `onboarding_started` | `step` | first-run page opened after sign-up |
| `feature_used` | `feature` (`via` server-side) | first open of an app screen per tab session; `repository_ask` / `repository_wiki` from the API |
| `search_performed` | `area`, `results`, `filters` | a project search returned (counts only, never the words) |
| `support_requested` | `channel` | a contact email link opened (anonymous allowed) |

State changes (API):

| Event | Properties | Where |
| --- | --- | --- |
| `signup_completed` | `method`, `referred`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` | `api/routers/workos.py` `provision` |
| `email_verified` | `method` | same place: WorkOS signs a person in only with a verified email |
| `referral_attributed` | `code` | sign-up with a `ref` |
| `organization_created` | `via` | audit `organization.created` |
| `onboarding_completed` | — | a person's first source added (once per person) |
| `source_added` | `kind`, `via` | audit `source.added` |
| `review_started` | `via` | audit `review.started` |
| `review_completed` | `ai`, `platform` | review engine, attributed to the requester |
| `first_value_reached` | `value` | **activation**: the first completed review a person asked for (once per person) |
| `report_exported` | `format`, `via` | audit `review.exported` |
| `share_created` | `via` | audit `review.share_created` |
| `plan_created` | `via` | audit `plan.created` |
| `integration_used` | `integration`, `action`, `via` | audit `integration.connected`, `slack.user_linked` |
| `returning_session` | `days_since_signup` (`d1`, `d2_7`, `d8_30`, `d31_plus`) | `GET /api/v1/me` on a later UTC day than sign-up, once a day |
| `subscription_started` | `plan`, `via` | checkout opened (only reachable while `ACF_BILLING_ENABLED`) |
| `subscription_converted` | `plan` | webhook moved the organization from the default plan to a paid one |
| `subscription_cancelled` | `plan` | webhook moved it from a paid plan back to the default |

Subscription events are wired and tested but cannot fire while billing is off: the checkout and webhook
routes are refused, and `stripe.apply` checks `billing_enabled` again.

Once-only events (`returning_session`, `first_value_reached`, `onboarding_completed`) are recorded by
`acf.record_product_event_once`, which checks and inserts under a per-person advisory lock. The migration
`b0028an` back-filled `first_value_reached` and `onboarding_completed` for people who reached them earlier,
dated from the reviews and sources tables.

Renamed in `b0028an`: `signup` → `signup_completed`, `org_created` → `organization_created`,
`connector_connected` → `integration_used` (`provider` → `integration`, `action: connected`).

## Definitions used by the staff Growth screen

Staff console → Growth (`GET /api/v1/staff/growth`, `acf.staff_growth`), counted from this database;
staff accounts are excluded everywhere; all days and weeks are UTC.

- **Sign-ups:** `users.created_at`, per day (30 days) and week (12 weeks).
- **Activation rate:** of the people who signed up in the last 90 days, the share with `first_value_reached`.
- **Retention cohorts:** people grouped by sign-up week; D1 / D7 / D30 = how many did anything in the
  product at least 1 / 7 / 30 days after signing up. A cohort too young to know is `null` ("Not yet").
- **Funnel (30 days):** visits (`landing_viewed`) → sign-ups → of them activated → of them returning.
- **Features:** `feature_used` by feature (events, distinct people); key actions by event.
- **Sources:** `signup_completed` by `utm_source`, else `referral` when referred, else `direct`; campaigns
  by `utm_campaign`/`utm_medium`; visits by referrer type.
- **Support:** `support_requested` by channel. **Subscriptions:** started / converted / cancelled (90 days).

## Volume and the free tier

Visits are one per tab session, feature opens one per screen per tab session, returning sessions one per
person per day. PostHog's free tier (1M events a month) is far above this; see POSTHOG_SETUP.md.
