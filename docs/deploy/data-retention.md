# Data retention

Owner decision of 2026-12-25. The privacy notice (`/privacy/`, "How long data is kept") states the same periods.

| Data | Period | How |
| --- | --- | --- |
| Organization audit events (`audit_events`: the security and sign-in log, with IP addresses) | 1 year | Scheduled clean-up job |
| Platform staff audit log (`acf.platform_audit`) | 3 years | Scheduled clean-up job |
| Deleted accounts | Pseudonymized immediately on deletion (unchanged) | `DELETE /api/v1/me` |
| Organization content (projects, reviews, reports) | Until an owner deletes it, or asks for erasure by email | Manual |

This product has no safety reports, moderation records, notifications or user-to-user messages, so those
periods from the decision do not apply here.

## The clean-up job

- Runs inside each API process (`acf.domains.audit.retention.run_forever`), first 5 minutes after start and then
  every `ACF_RETENTION_INTERVAL_HOURS` (default 24; `0` turns it off).
- A transaction-scoped Postgres advisory lock lets only one process work at a time; the others skip that run.
- Each step calls `acf.purge_expired(batch)` (migration 0019), which removes at most `batch` rows per kind in its
  own short transaction. The job repeats until a step removes less than a full batch (capped per run; the next run
  continues). Running it again removes nothing new.
- It touches only `audit_events`, `acf.platform_audit` and `audit_anchors`. The application role cannot delete
  audit rows itself; only the database function can, and only rows past their period.
- Audit events are hash-chained per organization. The job removes only the oldest part of a chain and stores the
  hash of the last removed event in `audit_anchors`; `GET /api/v1/audit-events/verify` starts from that anchor,
  so the remaining chain still verifies and tampering with it is still detected.
- Each run logs `retention run finished` with the rows removed per kind, or `retention run failed` with the error.
