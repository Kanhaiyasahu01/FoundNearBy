# Pilot daily cadence and GBP media

**Purpose:** keep FoundNearBy “always working” for owners (daily listing check +
attention summary) and let them draft Google photo uploads through the same
approval spine as posts — behind the GBP Provider Adapter.

**Code:**

| Area | Path |
| --- | --- |
| Media domain / jobs / actions | `src/server/media/` |
| Media mock store | `src/server/channels/gbp/local/media-store.ts` |
| Provider contract | `GbpProvider.createMedia` … `deleteMedia` |
| Wire (real Google) | `src/server/channels/gbp/wire/{client,schemas,map}.ts` |
| Pilot daily job | `src/server/pilot/daily-job.ts` |
| Pilot fan-out | `src/server/pilot/schedule-due.ts` (from `/api/jobs/run`) |
| UI | `/media`, Automation links |

## Env-only swap (posts + media)

| `GBP_PROVIDER` | Posts / media backend |
| --- | --- |
| `local` | FoundNearBy in-memory mock (offline E2E) |
| `sandbox` | FoundNearBy mock (hosted Sandbox API still 501s) — still `isSandbox: true` |
| `google` | Real My Business v4 wire (`GBP_GOOGLE_OAUTH_*` + encryption key) |

Product code never checks `provider.id`. UI asks `capabilities().posts` /
`capabilities().media`. When Sandbox ships real APIs, delete the mock branches
inside `channels/gbp/` only.

## Media flow

1. Owner opens `/media` (only if `media === "supported"`).
2. Submits https `sourceUrl` (+ optional caption) → `GBP_MEDIA_CREATE` Action
   awaiting approval.
3. Approve freezes payload → `gbp.media.apply` → `SUBMITTED` → delayed
   `gbp.media.verify` → `VERIFIED` only when `getMedia` finds the name.

Never auto-approved (same rule as posts).

### Photo drip: add photos from the phone, a few at a time

`/tools/photos` leads with **Add photos**. The owner picks up to 12 photos from the phone (each is
shrunk on the device to about 2048 px as a JPEG, because many phone photos are over the 5 MB limit,
then hosted on the image host (Cloudinary, through the `ImageStore` adapter) via `/api/posts/image`), says what each shows (the drip offers
every category except cover and profile, which a listing has only one of), and chooses a pace: one a
day, one every 3 days or one a week. Each photo becomes a `GBP_MEDIA_CREATE` action awaiting approval
with its own `scheduledFor` (the next posting hour in the Auto posts time zone, then one per step,
`media/drip-model.ts`) and a shared `batchId`. The **Coming up** list shows the thumbnails with their
times, one **Approve N photos** button per batch (`approvePhotoBatchAction`, scoped to the business,
the batch and AWAITING_APPROVAL, after the listing gate) and **Remove** on every photo until it is
sent (approved to dismissed is a legal move, and the apply job only claims an approved action). On
approval the apply job is queued for the photo's time (`runAt`), so each goes out on schedule. The
Ready list shows "Photo · goes live Thu 10:00". The paste-a-link form is still there, folded away.

**Tags and captions.** Each photo in the drip has an optional **private tag** ("diwali", "product", "offer"; tidied by `normalizeTag`, Hindi works) and an optional **caption** Google shows with it. The tag is never sent to Google: it is kept on the photo action and, once Google confirms the photo, found again by its Google name (`own-photos.ts`) so a post can pick a fitting photo.

**Photos for posts.** The agent now gives each post it drafts its own picture (the autopilot, and "Write with AI" when the owner picked no photo) (`media/photo-pick.ts`, pure): from the owner's photos already on Google, never the cover or logo, never one used in a post in the last 120 days, never one tagged for an occasion ("diwali") unless the post is about it, products first, then work, the place, people. When the autopilot has a topic ("diwali offer"), only a photo tagged for it fits; with none, the draft is marked **needs a photo** (`photoWanted`, `photoHint`), shows "· needs a photo" in Ready for your OK, and the approval screen explains what is wanted. **On the approval screen the owner can add, change or remove the photo** (a "Change photo" button opens the choices, "Remove photo" and the X cut it) (upload, a photo already on Google, or none) before approving (`freezeLocalPost` with the chosen photo). A photo picked from the listing is saved with its Google name, and the apply job looks its address up fresh just before sending (Google says a photo address "may change over time"), keeping the approved one if the lookup fails.

**Send now or schedule.** The drip's pace list starts with "All as soon as I approve" (no times; each
photo is sent right after approval, the job retrying if Google's 10-edits-a-minute limit asks for a
pause), then one a day, every 3 days or weekly. A post already had an optional schedule; empty means
"right after I approve".

**Pick a photo that is already on Google, for a post.** The post composer's photo field shows a strip
of the owner's own photos on the listing ("Pick a photo already on your Google listing", read live
from Google, customers' photos left out, `media/own-photos.ts`) and a strip of photos from the
listing's recent posts. Tapping one sets the post's photo link to its Google address, so nothing is
uploaded or hosted by us. Google's reference documents only a new link for a post's photo (no way to
attach a photo already on the listing by its id), so this passes the existing photo's own Google
address as that link. **Not yet proven:** that Google accepts its own photo address there; the first
real post on Harsh tests it, and a rejected post shows as failed. (Google's own dashboard lets you
pick from existing photos and upload video in a post; the API, as documented, takes photos by link
only.)

**The image host is cleaned up, never filled.** A hosted photo (photo drip or post photo) is deleted
from Cloudinary **a day after** Google's read-back confirms it (a profile photo found on the listing,
or a post live with its photo): the `images.release` job (`images/release-job.ts`, queued at
confirmation, run after `RELEASE_DELAY_MS`) calls `releaseImage` (`images/release.ts`;
`ImageStore.delete`, a signed `destroy` call that also clears the CDN copy). The day's delay is
deliberate: Google fetches the link itself, possibly minutes after the call, and a post's read-back
can show OUR link before Google has fetched it, so deleting at the moment of confirmation could leave
Google with nothing to fetch. A photo or post that was never sent and is removed or dismissed is
deleted at once (Google never saw it). A delete that fails is
logged and does not block the send; the daily Pilot sweep (`sweepStaleImages`) removes any hosted
photo older than 100 days (longer than the longest drip, 12 weekly photos) a batch at a time. Only
photos hosted by us are touched: a pasted link, or a photo already on Google, matches no hosted record
and is left alone.

**Why not store photos in our database, or upload bytes to Google directly?** Both were built and
dropped. Holding photo files in Postgres is the wrong layer (it bloats the database and its backups),
and a scheduled drip must keep each photo for days, so some file host is needed anyway; the owner chose
to keep Cloudinary and delete after use. Google's byte upload (`media:startUpload`, send the bytes,
`media.create` with a `dataRef`) is still in the Google client and unit-tested (`createMedia` with
`bytes`), but nothing uses it: Google takes **post** photos only as a link, and a link works for
profile photos too, so one path serves both.

**Bug fixed with this:** approving a photo used to rebuild the approved snapshot without its category,
so every photo would have gone to Google as "Other" and a cover or profile photo would never have been
read back correctly. `freezeMediaCreate` (`media/freeze.ts`) now builds the snapshot for every way of
approving a photo and keeps the category, caption (none on a cover), schedule and batch. No photo had
been approved before the fix, so none went out wrong.

Tests: `unit/server/media/freeze.test.ts`, `drip-model.test.ts`, `own-photos.test.ts`,
`unit/server/images/cloudinary.test.ts` (delete), `integration/db/image-release.test.ts`.

### Categories, the gallery and the read-back (F5 slice 1)

The upload form has **Where it goes**: cover, logo / profile, outside, inside, products, at work,
common area, team, or other (default). These are Google's `locationAssociation.category` values
(`GBP_MEDIA_UPLOAD_CATEGORIES`); `LOGO` is deprecated by Google (mapped to `PROFILE`) and is never
sent, and `ROOMS`, `MENU` and `FOOD_AND_DRINK` are left out (they suit only some business types).
`category` is optional in the stored payload, so actions saved before it existed still parse and
mean "other". Google allows a description only on a non-cover photo, so a cover keeps none. Per
Google's reference, photos must be at least 250 px on the short side and 10 KB, except cover and
profile; FoundNearBy does not fetch the owner's URL to check (that would be a server-side fetch of
an arbitrary address), it states the rule next to the field.

**Read-back.** A listing has one cover and one profile photo, and a profile photo keeps one fixed
name (`.../media/profile`), so "the name exists" would pass for the OLD photo. For those two
categories the apply job records the Google URL of the photo that was there (`previousGoogleUrl`),
and verification passes only when the photo Google shows has changed (`photoIsOnGoogle`,
`media/readback.ts`). Other categories verify as before, by name.

**Photos on Google** (`/tools/photos`, below the form): a read-only gallery from `listMedia`, grouped
by category, with "Showing N of total" from Google's `totalMediaItemCount` (one read is bounded at
three pages of 100). A photo Google attributes to someone else is marked "Customer". An unknown
category Google adds later reads "Other" and never breaks the page. There is no delete yet.

**Not yet verified on real Google:** the category on create, the list's `locationAssociation`,
`totalMediaItemCount` and whether customer photos appear in this list. Run
`GBP_PROVIDER=google npm run gbp:live-check` on a connected account (read-only; counts only).

## Pilot daily (`pilot.daily`)

Cron (`CRON_SECRET` → `/api/jobs/run`) fans out due businesses (~24h via
`Business.lastPilotDailyAt`):

1. Queue `gbp.detect` (profile drift → Actions).
2. Queue scheduled review sync.
3. Snapshot attention feed into an `AgentRun` (`kind: pilot.daily`, summary only).
4. Stamp `lastPilotDailyAt`.

**Does not** publish, reply, or upload without an owner-approved Action.

## Failure modes

| Case | Behaviour |
| --- | --- |
| Media capability unsupported | `/media` redirects to Automation Soon |
| Non-https URL | Rejected at Zod boundary |
| Apply/verify GBP error | Retry / FAILED with honest `lastError` |
| Pilot fan-out error | Logged; job drain still returns ok |

## Tests

| Suite | File |
| --- | --- |
| Unit | `__tests__/unit/server/media/payload.test.ts` |
| Unit | `__tests__/unit/server/posts/recurrence.test.ts`, `calendar-model.test.ts`, `payload.test.ts` |
| Unit | `__tests__/unit/server/channels/gbp/local/media-store.test.ts` |
| Unit | `__tests__/unit/server/pilot/policy.test.ts` |
| Unit | factory capabilities for local/sandbox media+posts |
| Smoke | `/media` guest-private |

## Where owners create posts / photos

| Entry | Route |
| --- | --- |
| Home → Create | `/posts`, `/media` |
| Automation | Draft post / Upload photo links |
| Tools | Google posts / Google photos (capability-gated) |
| Direct | `/posts`, `/media` |

Posts support an optional **schedule** (`datetime-local` → ISO on the Action).
After approve, `gbp.post.apply` is delayed via job `runAt` until that time.

Pilot: Automation card + **Run Pilot now** (same `pilot.daily` job as cron).

## Recurring posts and content calendar

Composer (`/tools/posts`) accepts **Repeat** (weekly / every 2 weeks / monthly)
plus **Posts** (2–8). `src/server/posts/recurrence.ts` (pure) expands the start
date into publish instants (monthly clamps to month end; last post must be
within 180 days). `createLocalPostDraftAction` then writes **one
`GBP_LOCAL_POST` Action per date** in a single transaction (two
`createManyAndReturn` statements, no per-post loop), each tagged in its payload
with `seriesId` / `seriesIndex` / `seriesTotal` (labels only; no schema change).

**Nothing is auto-approved.** Each post is `AWAITING_APPROVAL` and goes through
the same freeze → `gbp.post.apply` (delayed to `scheduledFor`) → verify spine.
`/tools/calendar` (`calendar-view.tsx`, loader `posts/calendar.ts`, pure model
`posts/calendar-model.ts`) lists Upcoming (soonest first) and History from one
bounded query (60 rows, scoped by the session's business). Status is the Action
status: **Confirmed** only when VERIFIED. A series with waiting posts shows
**Approve all N** (`approvePostSeriesAction`): same per-post validation and
guardrails as single approve, limited to this business and `AWAITING_APPROVAL`,
max 8, one transaction per post.

Times render in the viewer's own timezone (`local-time.tsx` client leaf).

## AI-written posts ("Write with AI")

On `/tools/posts` a second button, **Write with AI**, appears only when
`OPENROUTER_API_KEY` is set (`isLlmConfigured`). The text box becomes an
optional *idea* (trimmed, max 300 chars); the schedule / repeat fields decide
how many posts to write (one per date, max 8).

Flow: `draftPostsWithAiAction` (auth, posts capability, linked listing,
schedule rules shared with the manual path via `posts/schedule-input.ts`, daily
cap) -> enqueues `gbp.post.draft` (quick lane, 3 attempts, **no model call on the
request**) -> redirect to the calendar / composer with a "writing…" notice. The
job (`posts/draft-job.ts`) asks the Post Agent (`draft-posts.ts`, kind
`gbp.post_drafts`, one structured call for the whole series so wording varies)
and stores each text as an `AWAITING_APPROVAL` `GBP_LOCAL_POST` action with
`proposedBy: "agent"` through the same `createPostActions` as manual series.

Guarantees and limits:
- **Never sends.** The owner sees an *Agent draft* badge, can edit the text on
  the action page, and approves it like any post; the usual guardrails re-run
  at approve and before send.
- `selectDraftPosts` (pure) drops blank, over-long (>900), duplicate/near-
  duplicate and guardrail-blocked texts and never truncates or "repairs" text.
  If fewer than asked survive, the series is saved with what survived; if none
  survive the job fails and retries (then dead-letters).
- Prompt allows only canonical facts + the owner idea: no prices, offers,
  links, phone numbers or hashtags.
- Idempotent per submission: keys are derived from the batch id, a re-run finds
  them taken (`P2002`) and stops.
- Cap: 10 AI drafting runs per business per rolling 24 h (`draft-quota.ts`, one
  COUNT on `AgentRun`); failed runs count, so a failing model cannot loop spend.
- **Live status over SSE.** The redirect carries `?batch=<uuid>`; the posts page
  and calendar render a status card (`draft-status.tsx`, client leaf) from the
  real job: *Queued* -> *Writing your post* -> *N drafts are ready* (link to
  review), or *Trying again* / *Couldn't write the post*. While the request is
  in flight the card opens an `EventSource` to `GET /api/posts/draft-status?batch=`
  (`app/api/posts/draft-status/route.ts`). The route checks the session
  (401 guest, 403 wrong role, 400 bad batch, 404 no business), takes the
  business from the session (never the query) and streams
  `createDraftProgressStream` frames: `progress` only when the state changed,
  `done` (then close), `timeout` after 150 s, `error` if the database read
  fails, and a `: ping` comment every 15 s so proxies keep the connection.
  The server loop reads Postgres every 1.5 s (one indexed `Job` lookup, plus one
  COUNT once the job succeeded) and stops when the client disconnects. On
  `done` the card refreshes the page **once** to load the drafts, so the page
  (and the listing-posts API call) is no longer re-rendered every 2 s.
  "Ready" is claimed only when drafts exist; a finished job with none shows as
  failed; raw job errors are never shown; another tenant's batch id resolves to
  "can't find that request".
- SSE here is server-side polling of Postgres, not a push: it keeps the browser
  cheap, not the database idle. A push (Redis pub/sub from the worker) would
  remove that loop; not built because one tiny query per open stream is enough
  at this scale.
- Reverse proxies must not buffer the stream: the route sends
  `X-Accel-Buffering: no` and `Cache-Control: no-cache, no-transform`.
- **Draft shown in the box.** When a single (unscheduled) request is done, the
  posts page puts the saved text into **Post text** (`loadDraftedPostTexts`,
  tenant-scoped, server-rendered `defaultValue`; the textarea is re-keyed by the
  batch so it replaces a typed idea). The same draft is already an
  `AWAITING_APPROVAL` action, and the field's hint says so, because saving the
  form again would make a second copy. A multi-post series is not squeezed into
  one box; it appears on the calendar.
- **Write with AI** is a compact button above the post box (no explainer text;
  the placeholder says the box can hold an idea). An invisible first submit
  button keeps Enter on the manual Save path.
- Tests: `unit/server/posts/draft-model.test.ts`, `draft-status-model.test.ts`, `draft-status-stream.test.ts`, `schedule-input.test.ts`,
  `integration/db/post-draft-job.test.ts` (model faked; job, store and Postgres
  real).

## Auto posts (autopilot)

The **Automation** tab has an **Auto posts** card (shown when the provider's
`capabilities().posts` is `supported` and the AI key is set): on/off, how often
(weekly / every 2 weeks / monthly), local time, time zone, how many posts to keep
scheduled ahead (1-4) and an optional topic. Settings are validated against the
closed lists the form offers (`autopilot-model.ts`), stored on
`Business.postAutomation`, and saving queues one top-up (deduped per minute).

How it runs:
- The daily Pilot tick (`pilot.daily`) calls `queuePostAutopilot` (no-op when
  off), which enqueues `posts.autopilot` once per UTC day.
- `handlePostAutopilot` re-checks everything per run: enabled, provider
  capability (via `getGbpProvider().capabilities().posts` only, no provider
  names), AI configured, a connected listing and the 10/day AI cap.
- `planAutopilotSlots` (pure) counts pending future posts and returns only the
  missing publish times, one cadence step apart, in the owner's time zone (DST
  safe). Running it again is a no-op; a dismissed post is refilled; it pauses
  while 6+ posts wait for approval.
- One Post Agent call writes the whole batch (varied wording); the texts go
  through `saveAgentPostDrafts` as `AWAITING_APPROVAL` `GBP_LOCAL_POST` actions
  (`proposedBy: "agent"`, series-labelled so **Approve all** works on the
  calendar). The batch key is derived from the first slot, so a replay cannot
  store twice.

Sending without a tap is a **separate consent**: the **Auto-send Google posts**
toggle in the Automation card (policy `GBP_LOCAL_POST`). Only when it is on does
the job call `maybeAutoApproveActions`, which freezes each post with the same
`freezeLocalPost` checks as a human approve and queues `gbp.post.apply` delayed
to the scheduled time; text the checks block never reaches the queue. Manual
posts and "Write with AI" never auto-approve. Status stays honest: sent =
SUBMITTED, Confirmed only after read-back.

Failure modes: backend can't post / AI off / no listing -> the run is skipped
(the card says AI is off); model returns nothing usable -> job error, retried
then dead-lettered; Google error on apply -> the usual action failure and retry.

Tests: `unit/server/posts/autopilot-model.test.ts` (planner, zones, form),
`unit/server/automation/policy.test.ts`, `integration/db/post-autopilot.test.ts`
(drafts wait, idempotent, refill, off/no-capability, opt-in approval with delayed
apply, blocked text, backlog pause). Design: [ADR 0015](../decisions/0015-post-autopilot.md).

## Profile improvements (automation)

The **Automation** tab has a **Profile improvements** card with its own switch, separate from
Auto posts: on/off, how often (every week / 2 weeks / month) and which kinds to prepare (a
description rewrite, attributes). Settings live in `Business.profileImprovements`
(`improvements/settings-model.ts`, default off; unreadable stored data reads as off; the form
rejects values it never offered and an "on" with nothing chosen). The card is paused with a plain
note while the listing is unverified, and says when the AI is off.

How it runs: the end of `gbp.detect` (daily check, "Run now") calls `prepareWeeklyImprovements`
(`improvements/weekly.ts`), which requires the switch, the AI, a verified listing and a scan. A
finished `weekly.improvements` agent run inside the cadence window (`runWindowStart`: this week,
the last 2 weeks or the last 4 weeks, with the week defined by the same function and time zone as
the weekly plan on Home) means the cycle is done. The rest is unchanged: one open proposal per
kind, nothing new while 10+ items wait, a dismissed description rests 30 days and an approved one 90.
Results are `AWAITING_APPROVAL` actions; nothing reaches Google until the owner approves.

**A "no" sticks per kind.** For both the description and attributes, a dismissed proposal is left
alone for 30 days and an approved one rests for 90 (`fieldActionSince`, the rules are the pure
`decideImprovements`), so the owner is not asked the same thing again.

**Google's own suggestions (read-only for now).** The scan records, each time it runs, what Google
changed on the listing that the owner has not reviewed (`getGoogleUpdated`'s `diffMask`, plus the
names of services Google added that the owner's own list lacks) in `stats.googleSuggestions` of
`Business.optimizationScan`; stored scans from before still read back with none. The card lists them
("Google suggests changes to your listing") from the stored scan, with no Google call on page load,
and links to Google to accept or reject. Google lets an app accept (patch the listing with the value
`getGoogleUpdated` returns) or reject (patch with the owner's own value) per field through
`locations.patch` with an `updateMask`; building that into FoundNearBy is the next step, after the
suggestions have been seen on a real listing (it writes to the public listing, and for hours, phone and
website it needs a decision under ADR 0031).

**First-run choice on Home.** Until the owner has chosen, Home shows one card: "Let FoundNearBy do
your weekly Google work?" with **Turn on** and **Not now** (`components/dashboard/first-run-card.tsx`,
`improvements/first-run*.ts`). It shows only while neither Auto posts nor Profile improvements was
ever saved (the stored values are null), the listing is verified and the AI is on
(`shouldShowFirstRun`, pure). **Turn on** saves Profile improvements (weekly, description and
attributes) and Auto posts (weekly, two ahead, when this Google connection can post), queues a check
so the first items appear in about a minute, and shows a short "getting started" note; **Not now**
saves both as off. Either way the card never returns, and saving either card on the Automation page
also ends it. This tap is the owner's recorded choice; nothing is sent to Google without approval
(ADR 0027). A formal consent record with wording versions is still part of the launch gate.

Tests: `unit/server/improvements/settings-model.test.ts`, `weekly-model.test.ts`,
`suggestions-model.test.ts`, `first-run-model.test.ts`.

## Post photos (ImageStore adapter)

A post can carry one photo. Google fetches a public https URL (it never takes
bytes), so uploads are hosted by a separate adapter. Decision and options:
[ADR 0017](../decisions/0017-image-store-adapter.md).

```mermaid
flowchart LR
  Composer["Composer (PostImagePicker, client leaf)"] -->|multipart| Route["POST /api/posts/image"]
  Route --> Upload["uploadPostImage (validate, quota, record)"]
  Upload --> Store["getImageStore() -> Cloudinary / S3 later"]
  Composer -->|hidden imageUrl| Draft["post draft action (frozen at approve)"]
  Draft --> Apply["gbp.post.apply -> createLocalPost(imageUrl)"]
  Apply --> Verify["gbp.post.verify: text matches AND a photo is read back"]
```

- **Files:** `src/server/images/` (`types`, `validate`, `factory`, `upload`,
  `cloudinary/{config,store}`), `src/app/api/posts/image/route.ts`,
  `src/components/posts/{post-image-picker,post-photo}.tsx`.
- **Env (server-only):** `IMAGE_STORE=cloudinary`, `CLOUDINARY_CLOUD_NAME`,
  `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. Unset or partial = uploads are
  off; the composer still offers "paste a photo link".
- **Validation (from the bytes):** JPG or PNG by magic number, 10 KB to 5 MB,
  short edge at least 250px, at most 25 megapixels. 20 uploads per business per
  rolling day; each upload is an `ImageAsset` row (tenant from the session).
- **Where the photo goes:** `imageUrl` in the post proposal, frozen in the
  approved snapshot with the text, shown on the approval page, calendar rows and
  the listing. The Write with AI job attaches the chosen photo to every draft;
  autopilot posts have no photo yet.
- **Honest status:** apply fails (not text-only) if the backend lacks
  `postMedia`; verify retries until the read-back shows a photo. It compares
  presence, not URL, because Google re-hosts images.
- **Failure modes:** store off (501, paste a link), store error (502, nothing
  recorded), bad file (400, store never called), daily cap (429), foreign
  `Origin` (403), guest (401), wrong role (403).
- **Tests:** `unit/server/images/{validate,cloudinary}`, wire client and
  provider `describe.each` photo cases, `posts/{payload,freeze,calendar-model}`,
  `integration/db/image-upload`, `integration/db/post-apply-image`.

## Offer and event posts, and review to post

[ADR 0018](../decisions/0018-offer-event-posts-and-review-to-post.md).

- **Offer or event** (composer section, server-rendered `<details>`): Post type
  (Update / Offer / Event), title (58), start and end date, optional times,
  offers also coupon code (58), https redeem link, terms (5000). Parsed by
  `readPostTopic` (`posts/topic-input.ts`); schemas in `posts/payload.ts`
  (`postEventSchema`, `postOfferSchema`, topic/facts must agree). Start date must
  be within a year ahead and not in the past (UTC today minus one day of slack).
- **Only the owner's facts.** Write with AI refuses an offer or event; offers
  and events do not repeat (one set of dates). Guardrail subject is `offer` for
  offers (promo wording allowed), `post` otherwise; other rules still run.
- **Approval and verify.** `ActionView.topic/postFacts` list the facts on the
  approval page; the calendar and listing show an Offer/Event badge. Apply fails
  (never downgrades) when `postEvents` is unsupported. Verify needs the same
  topic and title in the read-back.
- **Share as a Google post** (review action page): `draftPostFromReviewAction`
  loads the owner's own review action, builds the text with
  `buildReviewSpotlight` (4-5 stars, comment present, at most 500 characters,
  quoted whole, credited by public name), runs guardrails, and creates a draft
  with batch key `review-<actionId>` (second click opens the same draft).
  Hidden for healthcare and legal listings and when posts are unsupported.
- **Files:** `src/server/posts/{topic,topic-input,review-spotlight,review-post-action}.ts`,
  `src/components/posts/{post-topic-fields,topic-badge}.tsx`.
- **Tests:** `unit/server/posts/{topic,topic-input,review-spotlight,freeze,payload}`,
  wire client and provider `describe.each` offer cases,
  `integration/db/post-apply-offer` (apply and verify an offer, unsupported
  fails, review batch idempotency).

## Post buttons (Call, Book, Order, Shop, Sign up, Learn more)

2026-11-25. A post carries one button, `callToActionType` (`posts/button.ts`), beside the old
`callToActionUrl`. **Call has no link** (Google says to leave `url` unset for CALL; the listing needs a
phone, so the composer only offers it with one); every other button needs a link. **A link with no
type is a Learn more button**, which is how every post was stored before, so older proposals and
approved snapshots still parse and send. Google ignores the button on an OFFER post, so an offer is
frozen and sent with none. The owner picks the button in the composer and can change or remove it on
the approval screen (the same fields, `PostButtonFields`); `freezeLocalPost` takes the choice and
freezes it with the text. Drafts from **Write with AI** and the autopilot start with **Call when the
listing has a phone** (`defaultButton`), otherwise none, and the owner still approves each one. The wire
client sends `callToAction: { actionType, url }` (no `url` for CALL), the replica enforces the same
rules, and the verify job checks that the button read back from Google is the one approved (older
posts with no stored type are not compared). Source: Google's `localPosts` reference
(ActionType: BOOK, ORDER, SHOP, LEARN_MORE, SIGN_UP, CALL; GET_OFFER is deprecated).
**Unproven on real Google:** that Google dials the listing's own number for CALL (the reference does
not say where the number comes from).

## Known limits / next

- Dev only: the local/sandbox mock post store is in memory per process, so a
  post created by `next dev` cannot be read back by a separate `npm run worker`
  (verify fails with "Post not visible yet"). Run jobs in one process when using
  the mocks; real Google has no such limit.
- Hosted photos are deleted after use (see "The image host is cleaned up, never filled"). A photo
  from a post or photo that FAILED stays until the 100-day sweep.
- Offers and events cannot be edited after approval and cannot repeat; no
  offer automation. A review longer than 500 characters is refused rather
  than shortened.
- Series is a fixed list of dates created up front, not an open-ended rule; a
  manual series repeats the same text (use **Write with AI** for varied text).
- Calendar is a list, not a month grid; editing a series' remaining posts
  means editing each Action.
- DB paths (`createPostActions`, `findWaitingSeriesPosts`, calendar load) live in
  `posts/series-store.ts` / `calendar.ts` and are covered by
  `integration/db/post-series.test.ts` against Postgres (ordering, duplicate
  batch rejected, tenant scoping, approved posts no longer "waiting"). The UI
  itself is not yet checked in a signed-in browser.
- No email digests, MCP, SEO/rank, or multi-location rollup — see
