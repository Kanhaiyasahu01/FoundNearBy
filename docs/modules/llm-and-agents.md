# LLM Gateway and agents (Reputation)

**Purpose:** draft structured content for the owner to approve. Agents
**propose**; the [action spine](./action-spine.md) and
[GBP provider](./gbp-channel.md) **execute**. Nothing is sent to Google (or the
sandbox) until the owner approves.

**Code:** `src/server/llm/`, `src/server/reputation/`, Actions UI
(`src/components/actions/`), jobs registered in `src/server/jobs/handlers.ts`.

**Decision:** [ADR 0007](../decisions/0007-llm-gateway-openrouter.md).

**Providers:** Gemini first when `GEMINI_API_KEY` is set, then OpenRouter ([ADR 0049](../decisions/0049-gemini-first-openrouter-fallback.md)).

## What this feature does (a leading competitor-like control)

| Path | Role |
| --- | --- |
| **Agent-operated** | Background job lists unanswered reviews and drafts a reply (OpenRouter, or a stub if LLM is off / fails). With autopilot, apply runs without a tap |
| **Owner-governed** | Owner opens the action, edits if needed, approves; only then does a worker call `GbpProvider.replyToReview` (unless autopilot already sent) |
| **Agent activity** | After autopilot sends, a nav badge + `/actions` **Agent activity** inbox lists unreviewed auto-sends. Owner can acknowledge (UX only), edit reply, or delete reply on the listing ([ADR 0009](../decisions/0009-agent-activity-acknowledge.md)) |

Same status machine as profile updates: `AWAITING_APPROVAL` → … → `VERIFIED`
after read-back. Autopilot is **opt-in per action type** (Account → Automation);
default remains require approval
([ADR 0008](../decisions/0008-automation-policy-per-action-type.md)).
Review-reply autopilot only auto-sends **4–5★** drafts; 1–3★ and unrated always
need a person ([ADR 0011](../decisions/0011-star-gate-and-posts-manual.md)).
**Per-star rules** ([ADR 0029](../decisions/0029-per-star-review-reply-rules.md),
`reputation/reply-rules.ts`): each rating has a mode (AI automatic, AI with approval, template,
ignore), an optional template and a one-line tone note. Review sync applies the rule when it
makes the draft; `maybeAutoApproveActions` decides what may send without a tap. Rules are
forced safe when read: 1–3★ never auto-send and are never ignored. An auto-sent reply must be
an AI draft (AI automatic) or the owner's own template (template mode): a generic stub is
never sent alone (`replySource`). Rules only apply to replies created after they were last
saved, so switching one on does not publish drafts that were already waiting. With nothing
saved the rules are derived from the old auto-send setting (4–5★ automatic when it was on), so
nothing changes until the owner saves them. They are edited in the **Review replies by star**
card on the Automation page (`components/automation/review-rules-card.tsx`,
`saveReviewReplyRulesAction`): the server takes the business from the session, accepts only that
business's own templates, and forces the 1–3★ limits again, so a forged form cannot get past
them. The old single switch is gone; the Automation card only lists what always asks first.

**Brand voice, language and variety** (2026-11-24, `reputation/voice.ts`, `draft-reply.ts`). The
owner sets a **voice** once for every reply (tone line, sign-off, up to five words that suit the
business) in "Your voice" at the top of the same card; it is stored in its own column
`Business.brandVoice`, with its own save action, so saving the voice never overwrites the star
rules and the reverse. The AI is told to **answer in the reviewer's language and script**
(Devanagari for Devanagari, Hinglish for Hinglish, English when there is no comment); the model
decides, since romanised Hindi cannot be told apart by script. The **sign-off is added in code**
(`applySignOff`), never left to the model, and is not doubled if the model wrote it. The words are
offered only for 4-5★, as at most one natural mention; guardrails and the category pack still win.
**Variety:** the sync passes the replies already on Google (the most recent eight, read from the
same list, nothing stored) plus the drafts made earlier in the same pass; a draft whose word pairs
overlap an earlier reply by half or more (`replySimilarity`, sign-off and reviewer's name removed)
gets one more try, and if still alike is stored with `tooSimilar: true`, which `maybeAutoApproveActions`
treats as "waits for the owner" even under AI automatic. Template mode is not checked (the owner chose it).

**Backlog drip** (`reputation/backlog-model.ts`). A review older than 7 days is "backlog". Each
sync (every ~45 minutes) drafts every new review, newest first, but only up to **3 backlog drafts
per business per 24 hours** (counted from actions marked `backlog: true` created in the last day),
newest first; the rest wait for a later pass. So a business that connects with forty unanswered
reviews gets three cards a day, and the owner's list never floods. A backlog reply **always waits
for the owner's tap**, even under AI automatic (`maybeAutoApproveActions` skips `backlog: true`), so
switching a rule on never publishes an old backlog by itself ([ADR 0029](../decisions/0029-per-star-review-reply-rules.md)
is unchanged). A held reply (backlog or too alike) shows a one-line reason on its approval screen
(`ActionView.heldNote`). The sync also no longer asks the AI for a draft of a review that
already has a reply card (it used to draft again every pass and throw the text away); a card still
waiting is handed to auto-approve again. A failed card is drafted again; a dismissed or sent one never.
Deterministic reply guardrails run before approve and again before
`replyToReview`. They include a **category pack** (healthcare, legal, or
general) picked from the business category: a pharmacy, clinic or law practice
cannot confirm a patient or client relationship, name the reviewer, mention a
condition, or promise a cure or legal outcome, even through auto-send. The
draft prompts get the same rules. See
[ADR 0016](../decisions/0016-category-guardrail-packs.md), `src/server/guardrails/packs.ts`.

## Architecture (where code lives)

Layers stay honest: UI never calls OpenRouter or GBP wire APIs. The worker runs
jobs; the Reputation Agent only **drafts**; the action spine + provider
**execute** after owner approval.

```mermaid
flowchart TB
  subgraph UI["UI — Server Components + thin actions"]
    ActionsPage["/actions — Check reviews"]
    ActionDetail["/actions/[id] — edit + Approve"]
  end

  subgraph Domain["Domain — src/server"]
    CheckAction["checkReviewsAction / approveActionAction"]
    Jobs["Job queue — gbp.reviews.sync / apply / verify"]
    Reputation["reputation/ — draft + sync/apply/verify handlers"]
    Spine["actions/ — Action + Recommendation store"]
    Gateway["llm/ — generateStructured gateway"]
    Gbp["channels/gbp — GbpProvider adapter"]
  end

  subgraph External["External / infra"]
    OR["OpenRouter API"]
    Sandbox["GBP Sandbox or Google<br/>swap by GBP_PROVIDER only"]
    PG[(Postgres — Action, AgentRun, LlmCall, Job)]
  end

  ActionsPage --> CheckAction
  ActionDetail --> CheckAction
  CheckAction --> Jobs
  Jobs --> Reputation
  Reputation --> Gateway
  Reputation --> Gbp
  Reputation --> Spine
  Gateway --> OR
  Gbp --> Sandbox
  Spine --> PG
  Gateway --> PG
  Jobs --> PG
```

## Agent diagram (Reputation Agent)

One agent kind today: `reputation.review_reply`. It is **not** allowed to write
to GBP. It only produces a draft string that becomes Action payload.

```mermaid
flowchart LR
  subgraph Inputs["Inputs — trusted server only"]
    Biz["BusinessSnapshot<br/>name, category, city, services"]
    Rev["GbpReview<br/>stars, comment, reviewer"]
  end

  subgraph Agent["Reputation Agent — draftReviewReply"]
    Kind["kind: reputation.review_reply"]
    Prompt["system + user prompt<br/>no invented offers/claims"]
    Run["AgentRun — RUNNING → SUCCEEDED/FAILED"]
    Call["LlmCall — model, tokens, outcome"]
    Schema["JSON Schema + Zod<br/>{ reply: string }"]
  end

  subgraph Out["Output — still a proposal"]
    Draft["draft reply text"]
    Action["Action GBP_REVIEW_REPLY<br/>AWAITING_APPROVAL<br/>proposedBy: agent"]
    Stub["On LLM off/fail:<br/>stub text, proposedBy: owner"]
  end

  Biz --> Prompt
  Rev --> Prompt
  Kind --> Run
  Prompt --> GatewayNode["LLM Gateway"]
  GatewayNode --> Call
  Call --> Schema
  Schema -->|ok| Draft
  Schema -->|fail / no key| Stub
  Draft --> Action
  Stub --> Action
  Run -.-> Call
```

```mermaid
flowchart TB
  subgraph AgentLoop["Inside generateStructured"]
    A1["Create AgentRun"] --> A2["POST OpenRouter chat completions<br/>response_format = json_schema"]
    A2 --> A3["Parse content JSON"]
    A3 --> A4{"Zod schema valid?"}
    A4 -->|yes| A5["LlmCall outcome=ok<br/>AgentRun SUCCEEDED"]
    A4 -->|no| A6["LlmCall schema_invalid<br/>AgentRun FAILED"]
    A2 -->|HTTP / timeout| A7["LlmCall provider_error<br/>AgentRun FAILED"]
  end
```

**Boundary rule:** `AgentRun` / `LlmCall` are cost and audit only. They are never
authority to publish. Publish authority is only an Action in `APPROVED`+ with a
frozen `approvedPayload`.

## End-to-end flow (owner + agent + GBP)

```mermaid
sequenceDiagram
  autonumber
  participant Owner
  participant App as Next.js app
  participant Q as Job queue
  participant W as Worker
  participant Agent as Reputation Agent
  participant OR as OpenRouter
  participant GBP as GbpProvider
  participant DB as Postgres

  Owner->>App: Check reviews
  App->>Q: enqueue gbp.reviews.sync
  App->>Owner: redirect /actions
  Q->>W: claim job
  W->>GBP: listReviews(location)
  GBP-->>W: reviews[]
  loop each unanswered review
    W->>Agent: draftReviewReply(business, review)
    Agent->>DB: AgentRun + LlmCall
    Agent->>OR: structured JSON reply
    OR-->>Agent: { reply }
    Agent-->>W: draft text
    W->>DB: Recommendation + Action AWAITING_APPROVAL
  end
  Owner->>App: open action, edit, Approve
  App->>DB: freeze approvedPayload, Action APPROVED
  App->>Q: enqueue gbp.review.apply
  Q->>W: claim apply
  W->>GBP: replyToReview(reviewName, reply)
  W->>DB: Action SUBMITTED + delayed verify job
  W->>GBP: listReviews read-back
  alt reply visible
    W->>DB: Action VERIFIED
  else not yet
    Note over W,DB: gbp.review.verify retries later
  end
```

## Dual control at a glance

```mermaid
flowchart TB
  subgraph AgentPath["Agent-operated"]
    Sync["gbp.reviews.sync"] --> Draft["Draft reply via agent or stub"]
    Draft --> Wait["Action AWAITING_APPROVAL"]
  end

  subgraph OwnerPath["Owner-governed"]
    Wait --> Edit["Owner edits reply"]
    Edit --> Approve["Approve — freeze approvedPayload"]
    Approve --> Apply["gbp.review.apply → replyToReview"]
    Apply --> Verify["gbp.review.verify → VERIFIED"]
  end

  style AgentPath fill:#f6f8fa,stroke:#57606a
  style OwnerPath fill:#ddf4ff,stroke:#0969da
```

## Env (server-only)

| Variable | Required | Default |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | for agent drafts | — (missing → stub reply, owner still works) |
| `OPENROUTER_MODEL` | no | `z-ai/glm-4.7-flash` |
| `OPENROUTER_BASE_URL` | no | `https://openrouter.ai/api/v1` (https only) |
| `OPENROUTER_TIMEOUT_MS` | no | `60000` (1s–120s) |
| `OPENROUTER_REASONING` | no | `off` or `default`. Unset: `off` for `z-ai/glm-*` models, `default` for any other |
| `OPENROUTER_DAILY_CALL_LIMIT` | no | **No limit by default** (owner, 2026-11-26: no limit while testing, the AI will be used a lot). Set a whole number from 1 to 100000 to cap the model calls ONE business may make in 24 hours. Unset, 0 or anything unreadable means no limit. **Set one before real customers use the app** |

**Which model, and what it costs (checked 2026-11-26).** The default `z-ai/glm-4.7-flash` is a PAID model, not a free
one (no `:free` version exists): about $0.06 per million input tokens and $0.40 per million output tokens on OpenRouter's
public list. A typical call here is about 300 tokens in and 100 out, roughly $0.0001, so 1,000 calls cost about 10 cents.
All 9 calls made so far used 4,290 tokens in total. OpenRouter also lists free (`:free`) models; they carry strict rate
limits and are not a good fit for a worker that drafts several things at once.

**How AI use is kept in check (2026-11-26).** Two layers:
- **An optional cap per business** (`OPENROUTER_DAILY_CALL_LIMIT`, off unless set). `generateStructured` counts that business's `LlmCall`
  rows (real model calls, not `AgentRun` rows, which also log non-AI work like the daily pilot) from the last 24 hours
  BEFORE creating any row or making any request, and throws `LlmLimitError` when the count is at the limit. A refused
  call therefore costs nothing. Callers degrade like any failed draft: a review keeps its stub (never sent without a
  tap), the weekly run leaves the week open, a services proposal is still offered unticked, a post draft job stops for
  the day. It is logged quietly, not as an error. Skipped when nothing is persisted (unit tests).
- **Intervals that already exist, per feature:** profile improvements run once per cadence (weekly, every 2 weeks or
  monthly) and prepare nothing while 10 or more items wait; a dismissed idea rests 30 days and an approved one 90; only
  ONE proposal of each kind is open at a time; a review is drafted once (a review with a reply card is never asked
  again) and old reviews only 3 a day; thinking is off (about 90 tokens a call) and each call is cut off at 60 s.

**Why thinking is off for the GLM flash default (2026-11-26).** Description drafts kept failing with
`LlmTimeoutError`. The `LlmCall` table showed 22 to 30 s per short draft and about half hitting the 30 s limit.
Measured on the same request: 19 to 30 s and about 600 tokens with the model's thinking, 3 s and about 90 tokens
with `reasoning: { enabled: false }` (sent only for the configured model, and only when `reasoning` is `off`, because
`require_parameters` could otherwise skip a provider that does not support it). The router stalled for about
30 s now and then (one of three probe runs), so the default limit is 60 s. **Cause found later the same day:** the
request sent `provider: { require_parameters: true }`, which routed calls to a provider that stalled, and every call
timed out with no tokens; the same request without it answers in 1 to 3 s. It is now off unless
`OPENROUTER_REQUIRE_PARAMETERS=on` (see plan-ai-daily-rhythm). A draft that fails is not saved and the
next check tries again.

GBP still uses `GBP_PROVIDER=sandbox` (or `google` later). Reviews go through the
Provider Adapter only — product code never branches on provider id.

Restart **both** `npm run dev` and `npm run worker` after changing these env
vars (the worker loads `.env` at start; drafts run in the worker process).

## LLM Gateway

- `generateStructured` (`src/server/llm/gateway.ts`): OpenRouter Chat Completions,
  JSON Schema response format, Zod validate, optional `AgentRun` / `LlmCall` rows.
- Fail closed without a key (`LlmNotConfiguredError`). Schema-invalid or HTTP
  errors are typed; bodies are not logged.
- Tables: [data-model](../data-model.md) (`AgentRun`, `LlmCall`).

## Reputation Agent flow

1. Owner taps **Check reviews** on `/actions` → `checkReviewsAction` →
   `gbp.reviews.sync`.
2. Worker: `loadGbpTarget` + `listReviews` (needs `capabilities().reviews`).
3. For each unanswered review: `draftReviewReply` → OpenRouter, or stub
   `"Thank you for your feedback…"` if LLM off/fails → upsert recommendation +
   `GBP_REVIEW_REPLY` action (`proposedBy: agent | owner`).
4. Owner opens `/actions/[id]`, edits reply, **Approve**.
5. `gbp.review.apply` → `replyToReview` → `SUBMITTED` + delayed
   `gbp.review.verify`.
6. Verify re-lists until `replyComment` matches; then `VERIFIED`.

Job types: `gbp.reviews.sync`, `gbp.review.apply`, `gbp.review.verify` (all
`quick` lane).

## Post Agent (AI-written posts)

Kind: `gbp.post_drafts` (`src/server/posts/draft-posts.ts`). One structured
call returns N varied post texts for a series; the `gbp.post.draft` job
(`posts/draft-job.ts`, `quick` lane) filters them (`selectDraftPosts`) and
stores each as an `AWAITING_APPROVAL` `GBP_LOCAL_POST` action marked
`proposedBy: "agent"`. Capped at 10 runs per business per 24 h. Details and
failure modes: [pilot-and-media](./pilot-and-media.md#ai-written-posts-write-with-ai).

## GBP Agent (profile description)

Kind: `gbp.profile_description` (`src/server/gbp-agent/draft-description.ts`).

During `gbp.detect`, if the canonical profile has **no** description, the GBP
Agent drafts one from name / category / city / services. That draft becomes a
normal `GBP_PROFILE_UPDATE` action (`field: description`) on the action
spine — owner edits and approves; worker applies via `updateLocation`. If
OpenRouter is off or the call fails, detect skips the draft (never invents).


## AI in more places (2026-11-26)

What AI can and cannot do, decided with the owner: AI writes and reads text; it cannot know facts (opening hours, a
phone number, a website) and it cannot see photos with the current text-only model (`z-ai/glm-4.7-flash`).

- **Prepared on its own.** A kind never prepared for a business (no proposal of that kind in any status) skips the weekly
  slot and is prepared at the next check (`neverPrepared` in `weekly-model.ts`, `loadPreparedFields` in `weekly.ts`),
  so services found missing at the first check are in "Ready for your OK" at once. Sunrise Medical needed this: its weekly
  slot had been used before the services kind existed. A kind already prepared keeps to the cadence; a full list
  (10 waiting) still stops everything; the "Profile improvements" switch (the first-run "Turn on") is still the consent.
- **Where the services come from.** The names are NOT made up by AI: they are the service types Google itself lists for
  the listing's main category (read from the Business Information API with the listing, `predefinedServiceNames`; for a
  pharmacy: Delivery, Prescription filling, Vaccinations, and so on). AI only points at the ones the owner's own profile
  text backs (with a checked quote), and those start ticked; every other service Google lists is offered unticked.
  Services of additional categories are not offered yet: the write path files a new service under the main category only.
- **Descriptions only for ticked services.** No description is written while the proposal is prepared. On the approval
  screen "Write descriptions for the ticked services with AI" writes a description only for the services the owner has
  ticked, only where the box is empty; unticked services get no AI call, are not sent to Google, and stay on offer for
  later (Home's "Services Google lists" card). The owner's ticks survive the round trip (`?ticked=0.3.5`), and the
  proposal keeps each service's source and quote (earlier, drafting dropped them and turned every Google-listed
  service into a ticked one).
- **Opening hours, in words** (`gbp.hours_parse`, `gbp-agent/parse-hours.ts`, `business/hours-from-words.ts`): the owner
  types "Mon to Sat 9am to 9pm, Sunday closed" and the grid fills in to check. The model restates only what was typed
  and answers "unclear" rather than guess; the answer is checked (real times, close after open, one period a day,
  split shifts refused with "set it on Google"). Nothing is saved or sent from it; the normal approval follows.
- **Better description on demand** (`improvements/description-actions.ts`): a button on the Business page's From Google
  card runs the same rewrite the weekly run makes and opens it for approval.
- **Owner text** (`owner.text_draft`, `gbp-agent/owner-text*.ts`): "Write with AI" for a reply template body and for a
  WhatsApp reply to an enquiry. Each kind has its own prompt and limit; a draft with a link, email, phone number, price
  or promise is dropped (`vetOwnerText`). It only fills a box; nothing is sent or saved by it. The enquiry text is
  treated as data, never as instructions to the model.
- **Not built:** photo captions and tags. A caption shown on Google that does not match the photo is a false claim, and
  the model cannot see the photo; it needs a vision-capable model (a cost decision for the owner). The review-request
  message is still a fixed template.

## Failure modes

| Situation | Behaviour |
| --- | --- |
| No `OPENROUTER_API_KEY` | Stub draft; owner edits and approves |
| LLM HTTP / schema failure | Logged by error name; stub draft |
| GBP reviews unsupported | Sync job permanent-fails honestly |
| Transient GBP error | Job retries |
| Reply not visible yet | Stays `SUBMITTED`; verify retries then stops with a note — never fake `VERIFIED` |
| Listing already replied | Skipped (has `replyComment`) |

## How to test in the app (manual)

Prerequisites: signed-in owner, onboarding done, **GBP Sandbox connected** for
the business, Postgres + Redis up, **worker running** with the same `.env` as
the web app (including OpenRouter if you want agent drafts).

1. Open **Actions** (`/actions`).
2. Tap **Check reviews** (read-only sync; may take a few seconds while the
   worker runs).
3. New cards appear for unanswered sandbox reviews (title like “Reply to …”).
   Open one — you should see the review text and a draft reply.
   - With OpenRouter: draft from the model; payload `proposedBy: "agent"`.
   - Without / on LLM error: stub text; you type the real reply.
4. Edit if you want → **Approve**. Status moves toward Sent / Confirmed.
5. Confirm in the worker log: `gbp.review.apply` then later verify. On sandbox,
   confirmation is test-mode honest wording, not “published on Google”.

Optional DB checks (dev only):

```sql
SELECT kind, status FROM "AgentRun" ORDER BY "createdAt" DESC LIMIT 5;
SELECT model, outcome, "totalTokens" FROM "LlmCall" ORDER BY "createdAt" DESC LIMIT 5;
SELECT type, status FROM "Action" WHERE type = 'GBP_REVIEW_REPLY' ORDER BY "createdAt" DESC LIMIT 10;
```

**Do not** point a shared demo key at production traffic while iterating; keep
sandbox + local worker for day-to-day checks.

## Automated tests (no OpenRouter tokens)

Unit tests mock `fetch` / config. They do **not** call OpenRouter and do not
spend credits:

```bash
npx jest --selectProjects unit --testPathPatterns='llm|reputation|wire/client|gbp/factory'
```

Also covered in the full unit suite: factory capabilities for `reviews` /
`reviewReplies`, payload Zod schemas, gateway schema reject path.

## Scheduled review sync (a leading competitor Phase 2)

- Cron `/api/jobs/run` fans out `enqueueDueReviewSyncs` for connected businesses
  whose `lastReviewsSyncAt` is null or older than ~45 minutes (bounded take).
- Manual **Check reviews** and scheduled enqueues use **time-bucketed**
  idempotency keys (permanent keys would block every later sync).
- Successful sync sets `Business.lastReviewsSyncAt` and `kickJobs()` after
  autopilot so apply jobs start promptly.
- Actions **Planned** shows next check copy; unanswered draft count/age is an
  SLA-*ish* strip (not a Google notification guarantee).

## Review-request link / QR

- `ReviewRequestLink` + public `/r/[token]` records clicks and redirects to
  `https://search.google.com/local/writereview?placeid=…` when
  `ChannelProfile.placeId` is present.
- Owner UI: Tools → **Ask for reviews**. Missing placeId → honest unavailable
  copy (never invent a Maps search URL as a review request).

## Known gaps

- No integration DB test for the full review approve → verify loop (profile
  flow is covered; review loop is unit + manual).
- Posts and other GBP writes remain capability-gated / unsupported on sandbox
  where advertised as such.
