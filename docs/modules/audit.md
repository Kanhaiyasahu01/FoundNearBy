# Visibility audit

**Purpose:** give the owner a first honest picture of how findable and
contactable their business is, with concrete next steps. It is the "aha" moment
right after onboarding.

**Code:** `src/server/audit/`, `src/components/audit/`, routes `/audit`,
`/audit/[auditId]`, job type `audit.run`.

## What it produces

A `VisibilityAudit` row (score 0 to 100, per-dimension breakdown, summary) with
`AuditFinding` rows (title, detail, severity, **evidence level**, one-tap fix
link). Methodology is versioned (`AUDIT_METHODOLOGY_VERSION = "v1"`) so an old
score is never silently reinterpreted when weights change.

| Dimension | Weight | v1 |
| --- | --- | --- |
| Business profile | 20 | measured from the canonical profile |
| Website | 20 | measured with a public reachability check |
| Conversion readiness | 10 | measured (contact channels) |
| Google presence | 15 | measured (listing linked or connected) |
| Directories | 15 | **not measured** |
| Reviews | 15 | **not measured** |
| AI search | 5 | **not measured** |

Dimensions v1 cannot measure are shown as "Not enough data" and are
**dropped from the average**; they never drag the score down and are never
guessed. This is the honesty rule from the product spec: no number without
evidence behind it.

### Evidence levels

| Level | Meaning |
| --- | --- |
| `CANONICAL` | From the owner's own profile |
| `PUBLIC` | Observed from a public check (for example the website responded) |
| `CONNECTED` | Read from a connected account (Google) |
| `UNAVAILABLE` | We could not measure this; we say so |

Test-backend Google data never counts as `CONNECTED` evidence of real Google.

## How a run works

```mermaid
sequenceDiagram
  participant U as Owner / profile.ready
  participant S as queueVisibilityAudit
  participant DB as Postgres
  participant W as Job runner
  U->>S: start audit
  S->>DB: reuse RUNNING audit if one started < 10 min ago, else create RUNNING row
  S->>DB: enqueue job audit.run (key audit.run:<auditId>, maxAttempts 1)
  W->>DB: claim job
  W->>W: computeVisibilityAudit (profile, website probe, google state)
  W->>DB: audit COMPLETE + findings (or FAILED)
  Note over U: /audit page polls (AutoRefresh) until it settles
```

- The RUNNING row exists immediately so the page shows progress while the
  network-touching work happens **off the request path**.
- A double tap returns the audit already in flight (stale after 10 minutes, so
  a crashed run cannot block new ones).
- `maxAttempts: 1`: the audit marks itself `FAILED`; retrying would only re-run a
  settled row.
- The job loads the business by id **and** re-reads the snapshot from the
  database; the payload is only a pointer, never data to trust.

## The website probe

`website-check.ts` is a best-effort HTTP check: only `http(s)`, **blocks private,
loopback and cloud-metadata hosts (SSRF guard)**, a 4 second timeout, and only
status and whether a title exists feed the score. It is not a crawler. Redirect
following and DNS rebinding are the limits of this guard; a stronger
network-level egress rule is the production hardening step noted in

## Finding keys

Stable strings so the UI and later automation can refer to them
(`missing_name`, `missing_services`, `no_contact_channel`, `missing_google_link`,
`google_connected`, `website_unreachable`, `website_no_https`,
`directories_unavailable`, ...). Add a key, never repurpose one.

## Changing the scoring

1. Edit `score.ts` / `methodology.ts`.
2. Bump `AUDIT_METHODOLOGY_VERSION` if weights or rules change.
3. Update the unit tests below and this file.

## Tests

Unit: `__tests__/unit/server/audit/` — `methodology` (weights and unavailable
set), `website-check` (invalid URLs, SSRF host blocklist, reachability / HTTPS /
title without throwing on network failure), `score` (dimension dropping from the
average, partial profile credit, service-area address skip, PUBLIC website
evidence, test-backend Google never counted as `CONNECTED`).
