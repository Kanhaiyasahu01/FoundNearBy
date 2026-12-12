# Action spine (recommendation, approval, action, verify)

**Purpose:** the one path by which FoundNearBy changes anything outside itself.
A suggestion is shown, the **owner approves**, the change is sent through a
channel adapter, and we only claim success after reading it back. Every future
automation (reviews, posts, websites) plugs into this same path.

**Code:** `src/server/actions/`, `src/server/reputation/`, `src/components/actions/`,
routes `/actions` and `/actions/[actionId]`. Decision:
[ADR 0003](../decisions/0003-approval-spine-honest-status.md). Agent drafts:
[llm-and-agents](./llm-and-agents.md).

## The vocabulary

| Thing | What it is |
| --- | --- |
| `Recommendation` | "We think X is worth doing", with evidence. Unique per `(business, key)`; re-detection updates it instead of piling up duplicates. `OPEN`, `RESOLVED` (the gap closed), `DISMISSED` |
| `Action` | One concrete change that would resolve a recommendation (`GBP_PROFILE_UPDATE`, `GBP_REVIEW_REPLY`, or `GBP_LOCAL_POST`). Has a `payload` (the proposal) and, after approval, a frozen `approvedPayload` |
| `Job` | The background work that detects, sends and verifies ([background-jobs.md](./background-jobs.md)) |

## The status machine 


```mermaid
stateDiagram-v2
  [*] --> AWAITING_APPROVAL: detect proposes
  AWAITING_APPROVAL --> APPROVED: owner approves (value frozen)
  AWAITING_APPROVAL --> DISMISSED: owner dismisses
  APPROVED --> RUNNING: worker claims
  APPROVED --> DISMISSED
  RUNNING --> SUBMITTED: provider accepted
  RUNNING --> APPROVED: transient failure, will retry
  RUNNING --> FAILED: needs the owner
  RUNNING --> DISMISSED: replaced by a newer approval, nothing sent
  SUBMITTED --> VERIFIED: read-back shows the value
  SUBMITTED --> FAILED
  SUBMITTED --> APPROVED: owner revises sent value
  SUBMITTED --> DISMISSED: owner deleted reply
  FAILED --> APPROVED: owner retries
  FAILED --> DISMISSED
  VERIFIED --> APPROVED: owner revises confirmed value
  VERIFIED --> DISMISSED: owner deleted reply
  DISMISSED --> [*]
```

Legal moves live as data in `status.ts` (`canTransition`, `assertTransition`);
the owner-facing wording is in `ACTION_STATUS_LABEL`. **Honesty rule:** nothing
says "published" before a read-back found the change. `SUBMITTED` reads "Sent,
confirming"; `VERIFIED` reads "Confirmed" (and in test mode, "Confirmed in test
mode"). Automation policy may auto-approve into `APPROVED` with
`autoApproved=true`, but verify still requires read-back
([ADR 0008](../decisions/0008-automation-policy-per-action-type.md)).

**Who may approve (ADR 0027):** critical changes always wait for the owner, whatever the
automation settings say: every profile change (categories, services, phone, website, hours,
description), every post, photo and delete. Only star-gated review replies can auto-approve
(`AUTOMATABLE_ACTION_TYPES` in `automation/policy.ts`; `parseAutomationPolicy` ignores a stored
AUTO_APPROVE for critical types and `isAutoApprove` is false for them). AI drafts, the owner decides;
the owner's own manual edit needs at most one confirm tap.
See [ADR 0027](../decisions/0027-critical-changes-always-ask.md).

**Agent activity (a leading competitor-style):** after autopilot sends, the action stays in
`SUBMITTED`/`VERIFIED` with `autoApproved=true` until the owner acknowledges.
`ownerAcknowledgedAt` is UX only — it clears the nav badge and the Agent activity
inbox; it does **not** delete anything on Google ([ADR 0009](../decisions/0009-agent-activity-acknowledge.md)).
Revise transitions (`SUBMITTED|VERIFIED → APPROVED`) are used only by owner
edit/delete-prep server actions, never by workers inventing them.

Every transition in the code is a conditional `UPDATE ... WHERE status = <from>`
(`transitionAction`). If two requests race (double click, duplicate job), only
one wins and the loser changes nothing.

## The GBP loop end to end

1. **Detect.** Saving the profile or tapping "Check Google" calls
   `requestGbpCheck`, which queues `gbp.detect`. The job **only reads** Google,
   compares each field with the canonical profile (`detectGbpSuggestions`) and
   writes recommendations and actions (`saveSuggestions`). It also resolves a
   recommendation whose gap closed by itself. Fields compared today:
   description, website, primary phone, opening hours. If the profile has no
   description, the GBP Agent may draft one (still needs approval).
2. **Review.** The owner opens `/actions/[actionId]`: current value on Google
   vs proposed value, with an editable proposed value. The page loads one action
   scoped by tenant; an id from another workspace is a 404.
3. **Approve.** `approveActionAction`: re-authorize on the server, refuse when
   the connected real-Google listing is `UNVERIFIED` (see
   [gbp-channel listing verification](./gbp-channel.md#listing-verification-voice-of-merchant)),
   validate the edited value, then `approveAndQueue` runs **one database
   transaction**: transition `AWAITING_APPROVAL → APPROVED` while writing
   `approvedPayload`, and insert the `gbp.apply` job (`enqueueJobIn`). After
   commit it wakes the job (Redis) and kicks the in-process runner. So an
   approved action can never be left without its job. Autopilot
   (`maybeAutoApproveActions`) also skips when the listing gate is blocked.
4. **Apply.** `handleGbpApply` claims `APPROVED → RUNNING`, builds the patch from
   the **frozen** `approvedPayload` (never the proposal), checks the provider is
   still the one that created the link and supports writes, re-checks listing
   verification (fail → `FAILED` with an owner-safe message), calls
   `provider.updateLocation`, then in **one database transaction** moves
   `RUNNING → SUBMITTED` and inserts the delayed `gbp.verify` job
   (`enqueueJobIn`, key `gbp.verify:<actionId>:<attempts>`). A crash cannot leave
   a SUBMITTED action without its verify job.
5. **Verify.** Right after that commit it reads the listing back. If the value is
   there: `SUBMITTED → VERIFIED` and the recommendation becomes `RESOLVED`. The
   delayed `gbp.verify` job still runs later and is a no-op when already
   confirmed. If the first read-back misses, that job checks again (10 minutes
   apart, 4 attempts) and then stops honestly: the action stays `SUBMITTED` with
   a note that Google has not shown it yet. It is never marked `VERIFIED` without
   evidence.

### Review replies (same spine)

1. **Detect.** "Check reviews" queues `gbp.reviews.sync`, which calls
   `GbpProvider.listReviews` and opens `GBP_REVIEW_REPLY` actions (agent draft
   or stub when OpenRouter is off).
2. **Approve.** Same `approveActionAction` freezes `{ reviewName, reply }` and
   queues `gbp.review.apply`. Autopilot may skip the tap ([ADR 0008](../decisions/0008-automation-policy-per-action-type.md)).
3. **Apply / verify.** `replyToReview` then delayed `gbp.review.verify` re-lists
   until the reply comment is present. Product code never branches on sandbox vs
   Google — only `capabilities().reviewReplies`.
4. **Agent activity.** Unreviewed auto-sends appear under Agent activity on
   `/actions` and on the Actions nav badge. Owner can **acknowledge** (badge only),
   **edit** (`editReviewReplyAction` → revise to APPROVED → apply+verify), or
   **delete** (`deleteReviewReplyAction` → `gbp.review.delete` →
   `deleteReviewReply` → DISMISSED + acknowledge after read-back shows no reply).
5. **Scheduled sync.** One review check runs at import (so counts show at once), then cron fans out
   `gbp.reviews.sync` about every 45 minutes for connected businesses. The 45 minutes is kept on purpose: a poll is
   one cheap Google read, and the AI is called only for a review that has no reply card yet, so a shorter or longer
   interval changes how fast a reply appears, not what the AI costs. Actions **Planned** shows the next check; Tools →
   Ask for reviews hosts the click-tracked write-a-review short link.

### Ordering: one field, one order

Approved changes to the same field of the same business must reach Google in
approval order, and an older value must never overwrite a newer one. The
recommendation identifies "this field of this business" and `approvedAt` is the
revision. Right after a worker claims an action (`RUNNING`), `checkWriteOrder`
decides:

| Result | When | What happens |
| --- | --- | --- |
| `superseded` | a later approval exists for this field (approved, running, submitted, verified or failed) | this action goes `RUNNING -> DISMISSED` ("Replaced by a newer approved change") and is never sent |
| `blocked` | an earlier approval is mid-send (`RUNNING`, fresh) | back to `APPROVED`, retry in 30 s; after the last attempt it fails with a retryable message |
| `clear` | neither | send |

Checking *after* claiming is what makes it race-free: if two start together they
see each other as running, the newer one waits and the older one is dropped as
superseded, so exactly the newest intent is sent, last. Different fields and
different businesses never wait on each other. See
[ADR 0006](../decisions/0006-job-system-hardening.md).

**Attributes are the exception that needs care here** ([ADR 0030](../decisions/0030-attributes-masked-update-owner-approved.md)):
an attributes action is a *partial* change, not a whole-field value, so a dropped older action
would lose its changes. `proposeAttributeChange` therefore builds each new proposal on top of any
change still awaiting, approved or sending, so the newest action always carries all of them.
Attributes are owner-started (detection never lists them as checked), are sent with
`updateAttributes` instead of `updateLocation`, are re-checked at apply (still allowed for the
category, not deprecated, the touched attributes unchanged on Google since the owner saw them),
and are confirmed by `getAttributes`, comparing only the touched attributes.

Failures are classified:

| Situation | Result |
| --- | --- |
| Transient (timeout, 5xx, rate limit) | `RUNNING → APPROVED`, job retries with backoff |
| Owner must act (reconnect, value rejected) | `FAILED` with a short, safe reason; owner can retry or dismiss |
| Process died mid-send | A `RUNNING` action untouched for 5 minutes can be reclaimed; re-sending is safe because the write sets fixed values |

## Safety properties

- **Server-owned truth.** Status, `approvedPayload` and the idempotency key are
  written only by the server. The client sends an action id and an edited value,
  nothing else; the id is looked up inside the caller's tenant.
- **Idempotent.** `idempotencyKey` is unique on `Action`, derived from the
  proposal (`suggestionIdempotencyKey` in `store.ts`) so re-detecting the same
  gap creates nothing new. Jobs have their own unique keys, for example
  `gbp.apply:<actionId>:<attempts>` and `gbp.verify:<actionId>:<attempts>` (the
  attempt count lets an owner retry after a failure, or a re-send after verify,
  without colliding with an earlier job row).
- **Mismatch guard.** If the listing is now linked through a different backend
  than when the action was created, the action fails closed
  ("The Google connection changed").
- **Provider-agnostic.** This module never says "sandbox" or "google"; it uses
  the provider contract and `capabilities().writeProfile` /
  `capabilities().reviewReplies`.

## Adding a new kind of action

1. Add the type to `ActionType` and extend the provider/channel contract first.
2. Add a Zod schema for its payload in `payload.ts` and a detector that proposes it.
3. Add a job handler, register it in `jobs/handlers.ts` with its lane
   (`quick`, or `heavy` for long work).
4. Reuse `transitionAction`, `approveAndQueue` and the read-back rule. Do not
   add a new status vocabulary.
5. Add unit tests (status, payload, detection) and a database test for the
   whole flow (`__tests__/integration/db/action-flow.test.ts`). Update this page.

## Tests

Unit: `status`, `agent-activity`, `payload`, `idempotency`, `gbp-diff`. Database:
`action-flow.test.ts` drives detect, approve, apply, verify (and failure, retry,
write-order paths, and the atomic SUBMITTED-plus-verify-job guarantee) against
Postgres and the local replica.
