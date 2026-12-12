# Decision records (ADRs)

A decision record explains **why** something is built the way it is, so nobody
has to re-argue it or undo it by accident. Write one when a choice is costly to
reverse, was debated, or would surprise a new teammate.

| # | Decision | Status |
| --- | --- | --- |
| [0001](./0001-gbp-provider-adapter.md) | Google Business Profile behind a Provider Adapter, swapped by env | Accepted |
| [0002](./0002-canonical-profile-source-of-truth.md) | The canonical profile is the source of truth; channels mirror it | Accepted |
| [0003](./0003-approval-spine-honest-status.md) | One approval spine, with honest statuses | Accepted |
| [0004](./0004-postgres-source-of-truth-with-redis-wakeups.md) | Postgres is the job queue; Redis only wakes workers | Accepted |
| [0005](./0005-root-tests-layout.md) | All tests live in the root `__tests__/` tree | Accepted |
| [0006](./0006-job-system-hardening.md) | Job system hardening: at-least-once, fencing, write order, operations (follows 0004) | Accepted |
| [0007](./0007-llm-gateway-openrouter.md) | LLM Gateway via OpenRouter; agents draft only, action spine publishes | Accepted |
| [0008](./0008-automation-policy-per-action-type.md) | Per ActionType REQUIRE_APPROVAL vs AUTO_APPROVE (a leading competitor-style) | Accepted |
| [0009](./0009-agent-activity-acknowledge.md) | Agent activity acknowledge is UX only; delete is a separate GBP write | Accepted |
| [0010](./0010-nav-and-multi-business.md) | a leading competitor five-tab nav + multi-business active cookie; Soon for unsupported GBP | Accepted |
| [0011](./0011-star-gate-and-posts-manual.md) | Star-gated review autopilot (4+); posts always manual; Local/Google posts adapter | Accepted |
| [0012](./0012-attention-health-templates.md) | Attention feed + profile health + business reply templates | Accepted |
| [0013](./0013-media-mock-and-pilot-daily.md) | Media on adapter (FoundNearBy mock for sandbox gaps) + Pilot daily | Accepted |
| [0014](./0014-tools-tray-nav.md) | Tools tray tab; Business moves to Account / Tools catalog | Accepted |
| [0015](./0015-post-autopilot.md) | Post autopilot: top-up scheduler on the existing action spine | Accepted |
| [0016](./0016-category-guardrail-packs.md) | Category guardrail packs (healthcare, legal) for replies and posts | Accepted |
| [0017](./0017-image-store-adapter.md) | ImageStore adapter for post photos (Cloudinary demo, S3/R2 later) | Accepted |
| [0018](./0018-offer-event-posts-and-review-to-post.md) | Offer and event posts, and sharing a review as a post | Accepted |
| [0019](./0019-enquiry-capture.md) | Enquiry capture: form leads vs WhatsApp interest | Accepted |
| [0020](./0020-home-app-launcher-layout.md) | Home as an app launcher: icon grid from the Tools catalog + insight rail | Accepted |
| [0021](./0021-tools-utility-shelf.md) | Tools tab is a utility shelf; product features stay on Home | Accepted |
| [0022](./0022-class-based-dark-mode.md) | Class-based dark mode; fixed `--brand` surfaces; system/light/dark | Accepted |
| [0024](./0024-multi-location-one-business-per-listing.md) | Multi-location: one Business per Google listing, grouped by Organization | Accepted |
| [0025](./0025-categories-owner-started-no-canonical-copy.md) | Categories are owner-started actions with no canonical copy | Accepted |
| [0026](./0026-services-add-only-one-action.md) | Services are pushed add-only, as one action per sync | Accepted |
| [0027](./0027-critical-changes-always-ask.md) | Critical changes always ask the owner, even in automation mode (supersedes the auto-approve part of 0008) | Accepted |
| [0028](./0028-profile-change-guard.md) | Profile change guard: snapshots and change records, never an automatic revert | Accepted |
| [0029](./0029-per-star-review-reply-rules.md) | Per-star review reply rules: AI automatic, AI with approval, template, ignore; 1-3 stars never send alone | Accepted |
| [0030](./0030-attributes-masked-update-owner-approved.md) | Attributes: masked update that touches only what the owner approved, never automatic | Proposed |
| [0031](./0031-google-is-the-source-of-truth.md) | Follow a leading competitor's data model: Google leads, a working copy is kept and refreshed from Google (amends 0002 for connected listings); never write name, address, phone, website or hours by default | Accepted |
| [0032](./0032-verify-first-gate.md) | Verify first: an unverified listing pauses everything that uses Google (one `googleAccess` rule); services read what Google publishes, and a services write is refused while Google has unreviewed service updates | Accepted |
| [0033](./0033-local-visibility-score.md) | One Local Visibility Score on Home (own versioned checklist incl. automation and visibility, scanned by the worker, no score while unverified), four small scores, a "Today" task card, and real Google numbers against the previous period | Accepted |
| [0034](./0034-four-tabs-tools-hub.md) | Four tabs (Home, Automation, Tools, Account): Reviews moves under Tools, growth tools first; Home is only what needs the owner today (supersedes the tab sets of 0014 and 0021) | Superseded in part by 0035 (the tab set) |
| [0035](./0035-reviews-tab-returns.md) | Five tabs: Home, Automation, Tools (centre), Reviews, Account; review replies badge on Reviews, other approvals on Tools | Accepted |
| [0036](./0036-weekly-plan.md) | A weekly plan of four habits (replies, ask for a review, photo, post) counted from real data, one shared week function, weeks in a row with one forgiven miss, locked until verified | Accepted |
| [0039](./0039-owner-updates-email-first.md) | Weekly update and monthly report: one channel-free content builder, delivered by email first through an adapter, WhatsApp as a second adapter later; complete periods in the business time zone | Accepted (channel order amended by 0040) |
| [0040](./0040-owner-channel-push-first.md) | Owner message channel built push first on an in-app notification table (digest, dedupe, quiet hours, nothing approved from a notification), email and WhatsApp later as adapters | Proposed |
| [0043](./0043-local-intel-module-and-provider-port.md) | Rank, competitor and AI-visibility features are one self-contained `local-intel` module (pure core, ports, tables keyed by `appRef` and `subjectRef`, no foreign keys to `Business`) behind a `LocalDataProvider` port with DataForSEO live and sandbox as one backend; sweep-collected results, a spend ledger before any spend; extract only when a second app needs it | Proposed |
| [0044](./0044-competitor-data-storage.md) | What we keep from competitor results (names only after DataForSEO confirms; numbers only until then) | Proposed |
| [0045](./0045-own-basemap-from-open-data.md) | Our own map behind the heat map, drawn once per area from open OpenStreetMap data (production needs our own copy of the data) | Accepted |
| [0042](./0042-in-app-editing-of-phone-website-hours.md) | Phone, website and opening hours are edited in the app: the entry becomes one awaiting-approval action built from a fresh Google read (not saved to the working copy first), detection leaves them alone, name and address stay on Google; amends 0031 point 4 | Accepted |
| [0023](./0023-error-boundaries-and-soft-fails.md) | Route error boundaries for crashes; return values for expected soft fails | Accepted |

## Template

Copy this into `NNNN-short-title.md`:

```markdown
# NNNN. Title

Status: Proposed | Accepted | Superseded by NNNN
Date: YYYY-MM-DD

## Context
What problem, what constraints.

## Decision
What we chose, in one or two sentences.

## Options considered
Each option with its honest pros and cons.

## Consequences
What gets easier, what gets harder, what we must remember.
```

Never edit an accepted record to change history. Add a new one that supersedes it.
| [0046](./0046-demo-workspaces.md) | Reviewer demos are private workspaces with a stand-in Google | Accepted |
| [0047](./0047-stripe-test-mode-billing.md) | Stripe Checkout in test mode, paywall on approvals | Accepted |
| [0048](./0048-payment-provider-port.md) | One payment port, Razorpay by default | Accepted |
