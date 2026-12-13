# Testing

All tests live in the root `__tests__/` tree, never next to source. Rule file:
`.cursor/rules/quality-gates.mdc`.

## The three suites

| Suite | Folder | Needs | Runs in `npm test`? |
| --- | --- | --- | --- |
| Unit | `__tests__/unit/` (mirrors `src/` path for path) | nothing | yes |
| Integration | `__tests__/integration/` | database tests need a `*_test` Postgres | yes |
| Smoke | `__tests__/smoke/` | a running URL (`SMOKE_BASE_URL`) | no, post-deploy only |

Shared fakes live in `__tests__/helpers/` and are imported as `@tests/helpers/...`
(`memory-job-store`, `memory-token-store`, `redirect`, `test-database`).

## Commands

| Command | What |
| --- | --- |
| `npm test` | unit + integration |
| `npm run test:unit` / `test:integration` | one project |
| `npm run test:smoke` | read-only checks against `SMOKE_BASE_URL`; safe against production |
| `npm run test:ci` | lint + typecheck + test (the deploy gate) |
| `npm run test:watch`, `test:coverage` | while developing |

## Database integration tests

They only run against a database whose name ends in `_test`, so they can never
touch your dev data. Setup is in [getting-started](./getting-started.md#tests).
Without that database configured those blocks show as skipped instead of
failing (so `npm test` still passes on a fresh clone, but run them before you
merge anything touching the queue, actions or linking). They cover the things unit tests cannot: row locking in the queue,
unique constraints (one listing per workspace), the whole approve to verified
flow, and transaction rollback.

## What is covered, by area

| Area | Where | Notable cases |
| --- | --- | --- |
| Auth roles | `unit/server/auth` | role parsing, home paths |
| Onboarding | `unit/server/business` | completeness, phone/website normalisation, step resume, import draft, linking, disconnect |
| GBP adapter | `unit/server/channels/gbp` | every backend through the same `describe.each` flow, factory fail-closed, wire client and mapper, PKCE, callback, local replica |
| Action spine | `unit/server/actions`, `integration/db/action-flow` | legal transitions, payload schemas, diffing, idempotency, detect, approve, apply, verify, failure and retry, write order, atomic SUBMITTED-plus-verify-job (including after fast-path confirm and re-send) |
| Visibility audit | `unit/server/audit` | methodology weights, unavailable dimensions dropped from the average, website SSRF guard and probe results, scoring (partial profile, service-area, PUBLIC website evidence, test Google never `CONNECTED`) |
| LLM / Reputation / GBP Agent | `unit/server/llm`, `unit/server/reputation`, wire review/performance cases in `unit/server/channels/gbp` | OpenRouter config fail-closed, mocked gateway JSON Schema path, review-reply payloads, listReviews/replyToReview/getPerformance wire client; **no live OpenRouter calls** |
| GBP insights / hours | `unit/server/gbp-insights`, `unit/server/business/hours`, `unit/server/actions` | Performance date window, hours serialize/format, hours field in gbp-diff/payload |
| Jobs | `unit/server/jobs`, `integration/db/job-store`, `integration/db/job-ops` | lanes, heartbeat vs stale lock, timeout and abort, lost lease, fencing a re-claimed job, idempotency-key conflicts, worker loop, wake-ups after commit, hung Redis, admin health, manual retry, retention |
| Home loading CLS | `unit/components/dashboard/dashboard-skeleton` | page fallback matches hero / launcher / insight footprints |
| Shell UI | `unit/components/ui/sidebar` | sidebar markup is identical on a phone and a desktop when `mobileSheet` is off (hydration safety) |
| Home launcher UI | `unit/components/dashboard/home-quick-access`, `dashboard-skeleton`, `unit/components/app/tools-catalog` | one tile per visible Home feature, capability-gated tools never render as dead tiles, Visibility audit not on Home Grow, Next-steps card caps rows / links the first actionable step; page skeleton matches hero/launcher/insight footprints |
| Tools utility shelf | `unit/components/app/utility-tools-catalog`, `unit/components/app/nav-items` | live vs Soon utilities, Tools active-path excludes `/tools/actions`, owner tab set still includes Tools |
| Appearance / theme | `unit/components/theme/theme-toggle` | segmented Dark sets theme; compact “Change appearance” cycles system → light |
| Secrets | `unit/lib/secret-box` | encryption round trip and tamper detection |
| Attention / health / templates | `unit/server/attention`, `unit/server/health`, `unit/server/reputation/templates` | feed ranking (failed → low★ → awaiting), health soon vs fail, template cap/validation |
| Pilot / media | `unit/server/pilot`, `unit/server/media`, `unit/server/channels/gbp/local/media-store` | daily due window, https-only media payload, mock store CRUD |
| Posts / calendar | `unit/server/posts` (`payload`, `recurrence`, `calendar-model`), `integration/db/post-series` | schedule parsing, series cadence/cap/window, calendar ordering and approve grouping; bulk create order, duplicate batch, tenant-scoped waiting query, calendar from real rows |
| AI posts | `unit/server/posts/draft-model`, `draft-status-model`, `draft-status-stream`, `schedule-input`, `integration/db/post-draft-job` | draft selection (dedupe, length, guardrails), shared schedule rules; job stores agent-marked drafts awaiting approval, idempotent per batch, no drafts when the model is unusable, per-business daily cap; status phases (queued/writing/retrying/done/failed) and tenant-scoped progress lookup; SSE stream (dedupe, done, timeout, disconnect, error without details, keep-alive); smoke: guest gets 401 on the stream |
| Auto posts | `unit/server/posts/autopilot-model`, `integration/db/post-autopilot` | planner (idempotent, refill, month clamp, DST, backlog pause), strict form parsing; job with faked model/capability: drafts wait, opt-in approval queues a delayed apply, blocked text never queued |
| Post photos | `unit/server/images` (`validate`, `cloudinary`), `unit/server/posts` (`payload`, `freeze`, `calendar-model`), wire client + provider photo cases, `integration/db/image-upload`, `integration/db/post-apply-image` | magic-byte type, size and dimension rules; Cloudinary signature (pinned vector), request shape, secret never sent or leaked, foreign host/URL refused; fail-closed factory; https-only photo URL; photo frozen with approved text; `media[].sourceUrl` on the wire; unsupported backend throws; DB: tenant-scoped record, per-business daily cap, store/validation failures record nothing, apply sends the photo and verify needs a read-back photo, unsupported backend fails the action; smoke: guest gets 401 on `POST /api/posts/image` |
| Offer and event posts, review to post | `unit/server/posts` (`topic`, `topic-input`, `review-spotlight`, `freeze`), wire client + provider offer cases, `integration/db/post-apply-offer` | date and title rules, owner-only facts, offer subject skips the promo rule only, apply/verify an offer, unsupported fails instead of downgrading, review quote rules (stars, length, translation, whitespace), batch key idempotency and tenant scope |
| Guardrails | `unit/server/guardrails/reply`, `integration/db/auto-approve-guardrails` | general rules (url, email, hashtag, offer, duplicate); category mapping; healthcare and legal pack rules (relationship, condition, reviewer name incl. generic Google names, cure and result claims, reply-only vs post); general pack adds nothing; DB: same reply auto-sends for a salon, is held for a pharmacy and a law firm |
| Reports | `unit/components/reports/report-overview` (status separation, empty periods, test-data labels), `unit/server/reports` (`model`, `review-analytics-model`), `unit/server/reputation/review-snapshot`, `integration/db/reports-load`, `integration/db/review-history` | range parsing, confirmed vs sent honesty, autopilot vs owner split; review diff/mapping, rating average and trend, median reply time; DB sync idempotence (unchanged re-sync writes nothing), tenant and window scoping |
| Guest routes | `smoke/guest` | private routes (including `/automation`, `/reviews`, `/tools/enquiries`, `/businesses`, `/account/templates`, `/admin`, `/admin/jobs`) redirect guests; public pages return 200; unknown `/c/…` and `/c/…/wa` → 404 |
| Enquiry capture | `unit/server/enquiries/*`, `integration/db/enquiry-capture`, attention feed unit | form token / spam / dedupe / wa.me / Zod; DB: enable, create+dedupe, tenant status, WA clicks ≠ leads, prune; attention `new_enquiries` |

## Rules when adding tests

- New behaviour that can regress (domain rules, scoring, authz, adapters) gets a test.
- Put the file at the mirrored path: `src/server/business/foo.ts` becomes
  `__tests__/unit/server/business/foo.test.ts`.
- Never delete or skip a test to land a change; move it with `git mv` or fix it.
- Adding a guest-reachable route or changing guest redirects adds a smoke check.
- Provider flows run against **every** backend with `describe.each`.
- Async Server Components cannot be rendered in Jest; cover them through
  their domain functions plus smoke/browser checks.

## Beyond the suites: verify the flow

Lint, types and tests do not catch redirect loops, 500s or slow routes. After
touching auth, routing or data loading, open the affected routes (signed in and
as a guest), read the dev server log for errors and repeated requests, and note
how many database queries each route makes.

## Known gaps

- Browser-level (end-to-end) tests are not set up; UI is checked manually at
  390, 768 and 1280 px.
