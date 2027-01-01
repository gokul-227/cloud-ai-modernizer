# PostHog setup (owner checklist)

Analytics already works without PostHog: the staff console → Growth reads the product's own database.
PostHog adds ad-hoc funnels and breakdowns. Nothing here costs money (PostHog EU free tier).

## 1. Project and secrets

1. Create (or reuse) a PostHog Cloud **EU** project. Settings → Project: turn **off** session replay,
   autocapture, heatmaps and surveys (the product sends server-side events only), and turn **on**
   "Discard client IP data".
2. In Infisical (production environment) set:
   - `ACF_POSTHOG_KEY` — the project API key (`phc_…`).
   - `ACF_ANALYTICS_ID_SALT` — a new random value (for example `openssl rand -hex 32`). Never change it
     later: a new salt splits every person in two.
   - Optional: `ACF_POSTHOG_HOST` (default `https://eu.i.posthog.com`), `ACF_POSTHOG_TIMEOUT_SECONDS`
     (default 2).
3. Re-render the VM environment and recreate the API container at the next deploy. With no key the code
   is a no-op and logs nothing.

## 2. Check that events arrive

Activity → Events, filter on `organization_created` or `returning_session`. Each event has an opaque
`distinct_id` (32 hex characters), `$geoip_disable: true`, and only the properties in EVENTS.md.

## 3. Insights to create (add all to one dashboard named "Growth")

| Name | Type | Definition |
| --- | --- | --- |
| Visitor → sign-up | Funnel | `landing_viewed` → `signup_completed` (aggregate counts; visitors have no person, so read this as a ratio of totals per week rather than a person funnel) |
| Sign-up → activation | Funnel (persons, 14-day window) | `signup_completed` → `first_value_reached` |
| Activation → returning | Funnel (persons, 30-day window) | `first_value_reached` → `returning_session` |
| Onboarding | Funnel (persons, 7 days) | `signup_completed` → `onboarding_completed` → `review_started` → `review_completed` |
| Free → paying | Funnel (persons, 30 days) | `signup_completed` → `subscription_started` → `subscription_converted` (empty while billing is off) |
| Paying → retained | Retention | start `subscription_converted`, return `returning_session`, weekly (empty while billing is off) |
| Sign-ups per week | Trends | `signup_completed`, total, weekly |
| Sign-ups by source | Trends | `signup_completed` broken down by `utm_source`; second series broken down by `referred` |
| Campaigns | Trends | `signup_completed` broken down by `utm_campaign`, last 90 days |
| Retention | Retention | start `signup_completed`, return any event, weekly, 8 periods |
| Returning people | Trends | `returning_session`, unique users, daily |
| Feature adoption | Trends | `feature_used` unique users broken down by `feature` |
| Key actions | Trends | `review_started`, `review_completed`, `report_exported`, `share_created`, `plan_created` |
| Integrations | Trends | `integration_used` broken down by `integration` |
| Search | Trends | `search_performed` broken down by `area`; average of `results` |
| Support requests | Trends | `support_requested` broken down by `channel`, weekly |
| Referrals | Trends | `referral_attributed` broken down by `code` |
| Landing pages | Trends | `landing_viewed` broken down by `page` and by `referrer` |

## 4. Free-tier guard

Expected volume is a few events per active person per day. Set a billing limit of 0 (free only) under
Organization → Billing so PostHog stops ingesting instead of charging if something misbehaves.
