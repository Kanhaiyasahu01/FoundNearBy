# Attention feed, profile health, and reply templates

**Purpose:** give owners a phone-first Home surface for “what needs me”, a
honest profile health score, and reusable review-reply snippets — without
inventing Google facts or bypassing the action spine.

**Code:**

| Area | Path |
| --- | --- |
| Attention feed | `src/server/attention/feed.ts` |
| Profile health | `src/server/health/profile-health.ts` |
| Reply templates | `src/server/reputation/templates.ts`, `template-actions.ts` |
| Home UI | `src/components/dashboard/attention-feed.tsx`, `profile-health-card.tsx` (a rail card: score + top 2 failing checks; the full list is on `/tools/business`) |
| Templates UI | `src/components/account/templates-view.tsx`, `/account/templates` |
| Picker leaf | `src/components/actions/reply-template-picker.tsx` |

## How it works

> **2026-11-26:** the feed has a new row kind, `add_photo` ("AI asks for a photo when one is wanted"). At most ONE
> photo request is shown: a waiting post whose draft asked for a photo and has none (`postWantsPhoto`, priority 25,
> opens that action, where the post's photo picker already lets the owner upload one) wins; otherwise Home adds the
> profile's own "too few photos" task from the Visibility score (`photo_count` only; priority 32, opens
> `/tools/photos`) with `withProfilePhotoRequest`, and that task then leaves "This week" so it is not listed twice.
> A stale profile (`photo_fresh`) is asked by the weekly "Add a photo" habit instead. No photo is asked for while the
> profile is not verified (nothing can be uploaded). Pure rules in `src/server/attention/photo-request.ts`; the Home
> headline count (`countNeedsYou`) is in `needs-count.ts`.

### Attention feed (`loadAttentionFeed`)

Three parallel reads: a bounded `Action` query (`AWAITING_APPROVAL` + `FAILED`,
take 40), a `Lead` count with status `NEW`, and the listing verification gate.
Ranked in memory:

1. **Failed** (priority 10) — send failed; open to retry.
2. **Verify Google listing** (priority 12) — real-Google `UNVERIFIED` only; count `1` → `/account#google-listing`.
3. **New enquiries** (priority 15) — synthetic row → `/tools/enquiries` when NEW &gt; 0.
4. **Low-star review reply** (≤3★, priority 20) — always needs a person; autopilot never sends these.
5. **Other awaiting** (priority 40) — profile / high-star / posts waiting on approval.

The loader returns the top 8; the Home card renders the first 3 (the rest are
one tap away under "All actions" → `/tools/actions`). Action rows deep-link to `/actions/[id]`. Summary counts
are from that recent action window (not a full-table scan); enquiry count is
exact for `NEW`.

### Profile health (`evaluateProfileHealth`)

Deterministic checks over the canonical `BusinessSnapshot` plus open Action
counts. Capability-gated items (`posts`, `photos`) stay **`soon`** and are
excluded from the score denominator — never a fake Google pass. Score =
`pass / (pass + fail)` among applicable checks.

### Reply templates

`ReplyTemplate` rows belong to a business (cascade delete). Cap 30. Owners CRUD
on `/account/templates`. On a review Action awaiting approval, the client picker
fills the approve textarea; **approve still runs server authz + guardrails**.
Templates are never authority.

## Failure modes

| Case | Behaviour |
| --- | --- |
| No awaiting / failed actions | Attention section hidden |
| GBP provider null | Google check is `soon` (not fail) |
| Posts/media unsupported | Health rows stay `soon` |
| Template over cap / empty body | Redirect with `?error=` |
| Client-only template insert | Harmless if approve text is empty; server validates |

## Tests

| Suite | File |
| --- | --- |
| Unit | `__tests__/unit/server/attention/feed.test.ts` |
| Unit | `__tests__/unit/server/health/profile-health.test.ts` |
| Unit | `__tests__/unit/server/reputation/templates.test.ts` |
| Smoke | `/account/templates` in guest private paths |

## DB round-trips (Home)

Relative to the previous awaiting-count strip, Home now also loads attention
(1 query) and health (2 counts + provider env read, no extra GBP HTTP). Scores,
audit, suggestions, and recent automations remain parallel in `Promise.all`.

## Known limits

- Attention counts are capped by the feed window (40), not global totals.
- Health does not call Google APIs; connected status comes from `ChannelProfile`.
- No template categories / variables yet.
