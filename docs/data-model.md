# Data model

PostgreSQL through Prisma. The schema is `prisma/schema.prisma`; migrations are
in `prisma/migrations/` (apply with `npx prisma migrate deploy`, create with
`npm run db:migrate`). The app depends on `DATABASE_URL` / `DIRECT_URL` only, so
the host (local Docker, Supabase, Neon, RDS) is swappable by env.

Design stance: **FoundNearBy's own record is the source of truth.** Google and
directories are channels that mirror it, never the other way round.

## Entity map

```mermaid
erDiagram
  User ||--o{ Account : "sign-in identities"
  User ||--o{ Session : "database sessions"
  User ||--o{ OrganizationMember : "belongs to"
  Organization ||--o{ OrganizationMember : "has"
  Organization ||--o{ Business : "owns"
  Organization ||--o{ GbpConnection : "Google grant per provider"
  Business ||--o{ Location : "has"
  Business ||--o{ Service : "offers"
  Business ||--o{ VisibilityAudit : "scored by"
  Business ||--o{ Recommendation : "gets"
  Business ||--o{ Action : "runs"
  Business ||--o{ ReplyTemplate : "saves"
  Business ||--o{ FixCheck : "asks to re-check"
  Business ||--o{ Review : "mirrors"
  Business ||--o{ ImageAsset : "uploads"
  Location ||--o{ ChannelProfile : "present on"
  VisibilityAudit ||--o{ AuditFinding : "explains"
  Recommendation ||--o{ Action : "fixed by"
```

`Job` stands alone (it references work by payload, not by foreign key).

## Tables, grouped by purpose

### Identity (Auth.js)

| Table | Purpose |
| --- | --- |
| `User` | A person. `role` is the platform role: `OWNER` (default), `AGENCY`, `ADMIN` |
| `Account` | The Google sign-in identity linked to a user (Auth.js adapter) |
| `Session` | Database session (`sessionToken` cookie). Auth.js uses database sessions, not JWT |
| `VerificationToken` | Required by the Auth.js adapter |

### Tenancy and the canonical profile

| Table | Purpose | Notes |
| --- | --- | --- |
| `Organization` | The tenant | Every business hangs under one |
| `OrganizationMember` | User ↔ organization with `MemberRole` (`OWNER`, `ADMIN`, `MEMBER`) | Unique per (org, user). The tenant filter in queries uses this |
| `Business` | The business: name, category, type (`STOREFRONT`, `SERVICE_AREA`, `HYBRID`), description, website | `onboardingStatus` is `DRAFT` until the required facts exist, then `STARTER_COMPLETE` |
| `Location` | A place: city, address, phone, WhatsApp, email | One primary location per business today |
| `Service` | A service the business offers | Unique per (business, name) |
| `ChannelProfile` | One external presence per location and channel (Google, website, directories) | `status`, `source` (`OWNER_PROVIDED`, `IMPORTED`, `VERIFIED`), `externalId`, optional `placeId` (write-a-review), `listingVerification` (`VERIFIED` / `UNVERIFIED` / `UNKNOWN` from voice-of-merchant — separate from `FactSource.VERIFIED`) |
| `ReviewRequestLink` | One short token per business for guest `/r/{token}` → Google write-a-review; click counts only; also how many times the owner sent the ready WhatsApp or SMS message (a count, never the customer's name or number) | `token`, `clickCount`, `lastClickedAt`, `sentCount`, `lastSentAt` |
| `EnquiryLink` | One public enquiry-page token per business (`/c/{token}`); disable without rotating | `token` unique, `enabled`; unique `businessId` |
| `Lead` | One consented form enquiry (never a WhatsApp tap) | `phone` E.164, `consentAt`, `status` (`NEW`/`CONTACTED`/`WON`/`LOST`), unique `dedupeKey` (`businessId:phone:UTC-day`); indexes `(businessId, createdAt)`, `(businessId, status)` |
| `EnquiryClickDaily` | Daily count of WhatsApp button taps on the enquiry page (interest only, no PII) | unique `(businessId, day)`; `count` |
| `Review` | Read-only mirror of the listing's reviews, written by `gbp.reviews.sync`; basis for ratings and reply-time analytics. The reply workflow stays on `Action` | `starRating`, `reviewedAt`, `replyComment`, `repliedAt` (provider times), `isTestData`; unique `(businessId, reviewId)`; index `(businessId, reviewedAt)`; cascade delete |
| `ImageAsset` | A photo uploaded through the ImageStore adapter: tenant-scoped record behind the daily upload cap, the "recent photos" row and later cleanup. Bytes live in the store, never in Postgres | `store` (adapter id), `ref` (store handle), `url` (public https), `width`/`height`/`bytes`, `contentType`; index `(businessId, createdAt)`; cascade delete |
| `ReplyTemplate` | Owner-saved review reply snippets for the Actions picker | Per business; max 30 enforced in domain code; cascade delete |
| `FixCheck` | "I've done this" on a fix made on Google: the score check id and when the re-check runs (request time plus about 10 minutes, Google's delay) | One row per business and check (`@@unique`); cascade delete; deleted after the next scan once the fix passes, or after a day. A separate table because the worker rewrites `Business.optimizationScan` on every scan |

`ChannelProfile` has a unique `(channel, externalId)`. That is the database-level
guarantee behind "one Google listing belongs to exactly one workspace": two
imports racing for the same listing cannot both win. For Google rows,
`externalId` is `<provider>:<locations/ID>` (for example `sandbox:locations/123`),
so test-backend rows can never be mistaken for real Google
(`src/server/channels/gbp/connection.ts`).

### Google connection

| Table | Purpose |
| --- | --- |
| `GbpConnection` | The owner's Google Business Profile grant, one per (organization, provider). Stores only the **refresh token, AES-256-GCM encrypted**. Access tokens are minted per use and never stored |

### Audit

| Table | Purpose |
| --- | --- |
| `VisibilityAudit` | One scored snapshot: status (`RUNNING`, `COMPLETE`, `FAILED`), `overallScore`, per-dimension JSON, `methodologyVersion` so old scores stay interpretable |
| `AuditFinding` | One finding: dimension, severity, **evidence level** (`CANONICAL`, `PUBLIC`, `CONNECTED`, `UNAVAILABLE`), optional call-to-action |

### Action spine

| Table | Purpose |
| --- | --- |
| `Recommendation` | A detected opportunity with evidence. Unique `(businessId, key)`, so re-detection updates rather than duplicates. Status `OPEN`, `RESOLVED`, `DISMISSED` |
| `Action` | One executable change. `payload` (proposal) vs `approvedPayload` (what the owner approved; the only thing ever sent). `status`: `AWAITING_APPROVAL → APPROVED → RUNNING → SUBMITTED → VERIFIED`, or `FAILED` / `DISMISSED`. `autoApproved` + `ownerAcknowledgedAt` drive the Agent activity badge (acknowledge ≠ delete on Google). Unique `idempotencyKey` |

### Background work

| Table | Purpose |
| --- | --- |
| `Job` | A unit of background work. `type`, `payload`, `status` (`QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED`), `runAt`, `attempts` / `maxAttempts`, `lockedAt` (heartbeat), `lastError` (class name or a safe message only), unique `idempotencyKey`. `attempts` is also the **fencing token** (every claim bumps it; state writes must match it), so it is never reset. `FAILED` is the dead-letter state and stays visible; old `SUCCEEDED` rows are pruned after 30 days |
| `AgentRun` | One agent attempt for a business (`kind` e.g. `reputation.review_reply`). Status `RUNNING` / `SUCCEEDED` / `FAILED`. Cost and audit only — never authority to publish |
| `LlmCall` | One model call inside an `AgentRun`: model, tokens, latency, outcome (`ok`, `schema_invalid`, `provider_error`, …). No prompt/completion bodies stored |

## Conventions

- **IDs** are cuid strings. Foreign keys cascade on delete from the tenant down.
- **Tenant scope is part of every query** (membership filter), never a trusted id from the client.
- **Indexes follow access paths**: tenant ids, foreign keys, `(status, runAt)` for the queue, `(businessId, status, createdAt)` for the action list.
- **Additive migrations first.** Avoid destructive changes without a plan; after any schema change run migrate + generate and restart the dev server and the worker.
- **Action JSON columns** (`payload`, `approvedPayload`) are always parsed with Zod on read (`src/server/actions/payload.ts`); a bad row fails safe instead of being trusted. `dimensionScores` is display-only.

## Migrations so far

| Migration | What it added |
| --- | --- |
| `20261110090244` (init) | Auth.js tables, organizations, businesses, locations, services, channel profiles |
| `20261110101404_add_user_role` | `User.role` |
| `20261110112009_add_business_domain` | Business domain fields |
| `20261110122259_add_visibility_audit` | Audit and findings |
| `20261113054616_add_gbp_connection` | Encrypted Google grant per provider |
| `20261113061939_index_channel_external_id`, `20261113070000_unique_channel_external_id` | One listing, one workspace guard |
| `20261113080000_action_spine` | Recommendations, actions, jobs |
| `20261113081000_recommendation_resolved` | `RESOLVED` recommendation status |
| `20261113120000_agent_run_llm_call` | `AgentRun`, `LlmCall` |
| `20261113123000_action_type_review_reply` | `ActionType.GBP_REVIEW_REPLY` |
| `20261113140000_location_regular_hours` | `Location.regularHours` (JSON) |
| `20261113150000_automation_policy` | `Business.automationPolicy`, `Action.autoApproved` |
| `20261113160000_action_owner_acknowledged` | `Action.ownerAcknowledgedAt` + index for Agent activity badge |
| `20261113170000_phase2_review_ops` | `Business.lastReviewsSyncAt`, `ChannelProfile.placeId`, `ReviewRequestLink` |
| `20261116120000_reply_templates` | `ReplyTemplate` (business-scoped reply snippets) |
| `20261126120000_add_fix_check` | `FixCheck` ("I've done this" re-check requests); additive |
| `20261116130000_media_and_pilot_daily` | `ActionType.GBP_MEDIA_CREATE`, `Business.lastPilotDailyAt` |
| `20261116090721_post_autopilot` | `Business.postAutomation` (JSON auto-post settings), `Business.lastPostAutopilotAt` |
| `20261125100000_action_type_place_action_link` | `ActionType.GBP_PLACE_ACTION_LINK` (booking and ordering links) |
| `20261124100000_add_brand_voice` | `Business.brandVoice` (JSON: tone, sign-off, words to use for review replies; null = none set; separate from `reviewReplyRules`) |
| `20261123130000_add_review_ask_counts` | `ReviewRequestLink.sentCount`, `ReviewRequestLink.lastSentAt` |
| `20261123120000_add_profile_improvements` | `Business.profileImprovements` (JSON profile-improvement settings; null = off) |
| `20261116094641_image_assets` | `ImageAsset` (uploaded post photos; index `(businessId, createdAt)`) |
| `20261116083631_review_history` | `Review` (synced review history; unique `(businessId, reviewId)`). Its timestamp sorts before the two above but it only depends on `Business`, so order is safe |
| `20261117045655_enquiry_capture` | `EnquiryLink`, `Lead` + `LeadStatus`, `EnquiryClickDaily` |
| `20261118124853_add_listing_verification` | `GbpListingVerification` enum + `ChannelProfile.listingVerification` (default `UNKNOWN`) |

## DemoListing

The stand-in Google listing of one reviewer demo workspace, as JSON. Deleted with its organization. See [modules/demo.md](./modules/demo.md).

## OrgSubscription

One paid subscription per organization and the gateway that sold it, as last reported. See [modules/billing.md](./modules/billing.md).

## Promo

The words of one review poster and video. See [modules/promo.md](./modules/promo.md).
