# Google Business Profile channel (Provider Adapter)

**Purpose:** talk to Google Business Profile (GBP) without the product knowing
which backend it is talking to. Today there are three backends; moving from the
fake to real Google is **an env change only**, no code change.

**Code:** `src/server/channels/gbp/`. Rule file: `.cursor/rules/gbp-provider-adapter.mdc`.
Decision record: [ADR 0001](../decisions/0001-gbp-provider-adapter.md).

## Why this exists

Real Google needs project approval (Business Profile API access and OAuth
verification) that takes time. (As of 2026-11-19 the product owner reports the real API
is set up; the write paths have not yet been verified on a real listing, see F0 in
product. So everything is built against a `GbpProvider` contract, and the
backend behind it is chosen by `GBP_PROVIDER`.

## Retry rules on the Google wire (verified by unit test)

`wire/client.ts` retries GET, PATCH, PUT and DELETE on 429, 5xx and network errors, because
repeating them cannot create a duplicate. **POST (create post, create photo) is retried on
429 only**: a timeout or 5xx can mean Google already created the item, and a retry would
publish twice. POST also gets a 20 s timeout since Google fetches the photo URL during the
call. An ambiguous POST failure surfaces as an error saying it may or may not have been
created, so the caller must read back before trying again.

## Phone writes (verified on real Google)

Google refuses to patch the primary phone alone (`updateMask=phoneNumbers.primaryPhone` is a
400: "primary or additional phone numbers cannot be updated independently"). `updateLocation`
therefore masks the whole `phoneNumbers` block and, before writing, reads the current
`additionalPhones` and re-sends them so they are not wiped. The offline replica enforces the
same rule. Manual check: `scripts/gbp-live-write-check.ts profile-noop` (unchanged values only).

## Categories (verified on real Google)

`GbpLocation.categories` = `{ primary, additional[] }` with Google ids (`categories/gcid:...`).
`provider.searchCategories(owner, query)` calls `categories.list` (needs `regionCode`,
`languageCode`, `view=BASIC`, `filter=displayName=<text>`; one page of 20; callers debounce typing
and the server limits searches per business). A write sends `updateMask=categories` with the **whole** block;
Google answers 400 to the primary or additional half alone, and the offline replica enforces the
same. Max nine additional. Capability `categories`: supported on local (offline catalog) and
Google, `unsupported` on the hosted sandbox until verified; writing also needs `writeProfile`.
Design: [ADR 0025](../decisions/0025-categories-owner-started-no-canonical-copy.md).
Scripts: `gbp:live-check` reads and searches; `gbp-live-write-check.ts categories-noop` re-sends the
current block unchanged. Both accept `--org` and print the organization they used.

## Services (slice 1: read and a safe write)

Google takes the service list only as a **whole** (`updateMask=serviceItems`; per-item update is
not supported), and each listing has an eligibility flag (`metadata.canModifyServiceList`, mapped
to `GbpLocation.canModifyServices`). Items are either *structured* (a Google-predefined service,
`serviceTypeId`) or *free-form* (`category` plus `label.displayName` and optional description).
Because a write replaces everything, `patch.addServices` is a **read-modify-write** inside the
wire client (`buildServiceItems`): it reads the current list raw, keeps every item exactly as
Google returned it (prices, languages, structured ids, anything Google adds later), appends the new
free-form items under the **primary category read fresh**, skips names already on the listing or
predefined for the category (case-insensitive), and sends nothing if nothing is new. It never
removes anything. Limits used: name 140, description 250 (Google's stated recommendations),
at most 30 new services per write, 200 in the list (a FoundNearBy guard). Capability `services`
(supported on real Google only; the local backend and the hosted sandbox answer `unsupported`).
Tests run the real client against a test-only offline copy of Google's API
(`__tests__/helpers/google-api-fake/`, never imported by the app) that enforces whole-list only,
eligibility, one item kind per item, a known category on free-form items, and strict field names.
**Not yet verified on real Google:** the free-form field name. The reference says `category`
(a category id); Google's guide example says `categoryId`. Both real listings currently have no
services, and a real write is visible to customers, so this waits for the owner's go-ahead.

## Attributes (slice 1: Google plumbing)

Design: [ADR 0030](../decisions/0030-attributes-masked-update-owner-approved.md). Three provider
methods: `getAttributes` (what is set, `GET locations/{id}/attributes`), `listAttributeMetadata`
(what the listing's category allows, `GET attributes?parent=locations/{id}&pageSize=200`, at most 3
pages; **no** region, language or category with `parent`, Google answers 400) and `updateAttributes`
(`PATCH locations/{id}/attributes?attributeMask=...`). Value kinds: `BOOL`, `ENUM`,
`REPEATED_ENUM`, `URL`; unknown kinds from Google are skipped, never guessed. A multi-choice
value keeps its explicit "no" choices (`unsetChoices`, Google's `unsetValues`) and sends them back,
because a masked write replaces the whole attribute.
`buildAttributesUpdate` (`wire/attributes.ts`) is pure and unit-tested: the mask lists exactly the
attributes set or removed (a removal is in the mask with no entry), and it refuses an empty change,
a malformed id (`attributes/[a-z0-9_]`), duplicates, an id both set and removed, a value that does
not fit its kind, and more than 100 changes. Capability `attributes`: supported on real Google
only; the local backend and the hosted sandbox answer `unsupported`. The test-only offline copy of
Google's API (`__tests__/helpers/google-api-fake/attributes-replica.ts`) enforces Google's rules: `parent`
excludes language/region/category, only masked attributes change, a masked attribute without an
entry is removed, values must fit their kind and choices, links must be https, deprecated
attributes are accepted but not saved.
**Not yet verified on real Google:** a write (mask form `attributes/x`).

**Slice 2: the approval action.** `proposeAttributeChange` (`actions/attribute-proposal.ts`) turns
the owner's saved choices into ONE owner-started `attributes` action (value = a partial
`{set, unset}`; `current` = what Google showed for the touched attributes), built by the pure
`buildAttributeProposal` (`actions/attribute-change.ts`) on top of any change still waiting. Apply
(`gbp.apply`) re-checks, writes with `updateAttributes` and `getAttributes` confirms. The approval
screen is a plain confirm (no tick boxes, no editable box); a posted value is ignored. No profile
write can be proposed on the local backend (`writeProfile` and `attributes` are unsupported
there), so this runs only against real Google in the app and is exercised through the test-only
offline copy of Google's API in tests.

**Slice 3: the Business-page card.** `GoogleAttributesCard` (`components/business/`, behind
Suspense) shows the listing's allowed, non-deprecated attributes grouped and collapsed, each as the
control for its kind (Yes/No/Not set, one choice, ticked choices, https link), starting from what
Google shows with any waiting change laid over it (`effectiveAttributes`). One "Review changes"
form posts every attribute shown; `parseAttributeAnswers` (`actions/attribute-form.ts`) turns the
posts into changes (empty = Not set = a removal) and `buildAttributeProposal` drops everything
unchanged, so only real changes reach the confirm screen. The 100-change cap counts the net
change, not the posted answers. An attribute whose current value a control cannot show exactly (a
choice Google no longer lists, a non-https or several links, an unset yes/no) is shown read-only
and never posted (`attributeFitsControl`), and an answer equal to what Google already holds is
skipped before it is validated, so a card that posts everything can never alter an attribute the
owner did not change. On the local backend the card is read-only with a plain note.

**AI suggestions (slice 3b).** "Suggest with AI" on the card (`suggestAttributesAction`) makes ONE
model call (`gbp-agent/suggest-attributes.ts`, kind `gbp.attribute_suggestions`) over the owner's own
description and service names, then keeps only answers that pass `vetSuggestions`
(`actions/attribute-suggest.ts`, pure): allowed, not deprecated, not owner-only, not already set,
positive only, fitting its kind, with a word-for-word quote from the owner's text. Survivors travel
in the `?ai=` link and fill the card's controls with a "your text says '...'" note; the card
re-checks them with the same function, so a crafted link fills in nothing. Nothing is saved or sent
until the owner presses Review changes and approves. Rate limited per business; hidden where the
connection cannot write.

## Profile change guard (slice 1: record changes)

`gbp.detect` already reads the listing (daily and after a save). `recordListingChanges`
(`guard/record.ts`) reuses that read, so the guard makes no extra Google call. It reduces the listing
to comparable fields (`guard/snapshot.ts`: name, address, phone, website, description, hours,
categories, services), diffs it against the last stored `ListingSnapshot` (`guard/diff.ts`), and writes
one `ListingChange` per field that changed. Rules that matter: comparison is by **key** (same rules as
detection's read-back check, so reformatting is not a change); the first look, and a look at a
different `externalId`, only set the baseline; a change is `FOUNDNEARBY` only when one of our own sent
actions explains Google's current value, otherwise `OUTSIDE` (Google never says who edited); the
snapshot swap checks its version and each change has an idempotency key, so overlapping runs record it
once; history older than 180 days is dropped. The guard writes only its own tables and creates no
action. A failure (or a database without the tables) is logged and skipped. Design:
[ADR 0028](../decisions/0028-profile-change-guard.md). Needs `prisma migrate deploy`
(migration `add_listing_guard`).

**Showing the changes (slice 2a).** `guard/changes.ts` reads and acknowledges changes, always scoped to
the business from the session. `countOpenOutsideChanges` (one count, zero on a database without the
tables) feeds a `listing_changed` row in the Home attention feed (`attention/feed.ts`, priority 14).
`ChangesView` (`/tools/changes`) lists open outside changes first, then earlier ones. "Got it" and "Got it,
all" (`guard/actions.ts`) only set a change to `ACKNOWLEDGED`: nothing is sent to Google, and nothing is
reverted.

**Keep this change (slice 2b).** For phone, website and description changed outside FoundNearBy,
`keepListingChange` (`guard/keep.ts`) copies Google's value into the owner's profile and marks the change
seen. `keepValueFor` (`guard/keep-rules.ts`, pure) validates it with the same rules as the profile form and
refuses an emptied field (it would blank the profile) or a description over the profile's 600 characters.
It is scoped to the business, works only on an OPEN change made outside FoundNearBy, and queues a profile
check so a waiting "make Google match" suggestion for that field closes. Nothing is sent to Google.

**Watch or ignore (slice 3a).** The Changes page ends with a "What we watch" list: one Watching or
Ignoring toggle per field (`setFieldWatchAction`, `guard/watch.ts`). The choice is stored on
`Business.guardIgnoredFields`. `recordListingChanges` still records an ignored field's change, but as
already seen, so nothing alerts and the history is complete. Ignoring does not affect detection's
"make Google match your profile" suggestions.

**Put it back (slice 3b).** Each change stores `beforeData` / `afterData` (categories: ids and names;
services: names), taken from an optional `data` on the snapshot field. On the Changes page an outside
categories change offers **Put categories back** (`restoreCategoriesChange`, `guard/restore.ts`;
rules in `guard/restore-rules.ts`): an awaiting-approval categories action that re-adds what the
change removed and takes off what it added, against Google now, never touching the main category.
An outside services change offers **Add back to my profile** (`addBackServices`): the missing names
go into the owner's profile and the next check proposes the Google add for approval. Changes
recorded before this have no values and offer neither.

## Sync from Google: the working copy follows Google (ADR 0031)

`gbp.detect` is the sync. Each run reads the listing, lets the change guard record what changed
(`guard/record.ts` now also returns the differences it found), then `syncWorkingCopy`
(`guard/sync-copy.ts`; pure rules in `planCopySync`) refreshes our working copy from what Google
shows. It writes only our own database, never Google. Rules, each chosen to keep an entry gate or
a safety pack intact:

- **Name, description, website, hours:** copied from Google (a description or website Google no
  longer has becomes empty; a name is never blanked; a description longer than the profile form's
  600 characters is kept as is).
- **Phone:** copied in the normalised form when Google has a number we can parse; **never blanked**
  (the product's entry gate needs a phone or WhatsApp number).
- **Address parts:** only when Google returns an address (service-area businesses hide it); the
  city is never blanked.
- **`Business.category` is not touched:** the healthcare and legal guardrail packs are chosen from
  the owner's own label.
- **Services:** names on Google that the copy lacks are added; a service is deleted only when the
  guard just saw Google remove it, never one that was never on Google, and never the last one.

Detection no longer proposes "make Google match your profile" for description, website, phone or
hours (the copy now matches Google). It still proposes the owner's own services Google lacks, and an
AI-drafted description when the listing has none. If the sync itself fails, nothing is pushed.
Tests that need a copy-vs-Google proposal use `__tests__/helpers/propose-from-copy.ts`.

## The layers

```text
product code (actions, views, audit)  knows only: GbpProvider + domain types (GbpLocation ...)
        |  getGbpProvider()   the ONLY place that reads GBP_PROVIDER      (factory.ts)
        v
GbpProvider                   the contract                                (provider.ts)
        v
OAuthGbpProvider              one class for every Google-shaped OAuth backend (oauth/provider.ts)
SandboxGbpProvider            static-token sandbox (shared server credential, dev only)
LocalGbpProvider              offline in-process fake                     (local/provider.ts)
        v
backend config                hosts, credentials, scope                   (sandbox/oauth-config.ts, google/config.ts)
        v
wire/                         REST client + zod schemas + mapper          (wire/client.ts, schemas.ts, map.ts)
```

| `GBP_PROVIDER` | What it is | Evidence status |
| --- | --- | --- |
| *(unset)* | GBP off. "Import from Google" shows as unavailable; manual entry is used | n/a |
| `local` | Offline replica with four invented businesses, no account or network. Refused when `NODE_ENV=production`. **No writes** (answers `unsupported`) | Test data |
| `sandbox` | The hosted GBP Sandbox: a Google-shaped replica with fake data, either one shared static token or a per-owner OAuth consent flow | Test data |
| `google` | Real Google, same OAuth class, different env values | Real |

## The contract

`GbpProvider` offers `beginConnect`, `completeConnect`, `listLocations`,
`disconnect`, `capabilities()` and (for writes) `updateLocation`. Domain types
only cross the boundary; wire JSON, tokens, hosts and Prisma shapes never do.

`capabilities()` is the honest truth of each backend (for example
`writeProfile`). Product code asks capabilities, never the provider's name.
Something a backend cannot do answers `GbpUnsupportedError`, never a silent
fake success.

## Rules (the ones that bite)

1. **No provider branching outside `src/server/channels/gbp/`.** No
   `if (id === "sandbox")`. UI uses flags such as `isSandbox` and capabilities.
2. **Fail closed.** Missing or partial config means `getGbpProvider()` returns
   `null` and GBP is off. It never falls back to another credential (for example
   a static token when OAuth is half configured).
3. **Credentials never cross backends.** Sandbox tokens are refused for Google
   hosts; Google hosts are constants in code (no env override); sign-in
   credentials (`AUTH_GOOGLE_*`) are never reused for Business Profile access;
   refresh tokens are stored per provider.
4. **Honest status.** Test backends set `isSandbox: true`, store
   `externalId` as `<provider>:<resource>` and are never counted as real Google
   evidence or shown as published/verified on Google
   (`isTestBackendExternalId`). Product copy says "test environment", never a
   provider name.
5. **Secrets** live in env, server-only, never logged. Logs carry `error.name`.
6. **Tenant scope.** A workspace sees only listings its own grant can reach, and
   never listings linked to another workspace.
7. **Writes need owner approval and an idempotency key**, and run only through
   the approved-action runner ([action-spine.md](./action-spine.md)).

## OAuth consent flow (sandbox and Google)

Authorization code + **PKCE** (used even for a confidential client; it stops a
stolen code being redeemed). State and verifier travel in an encrypted,
short-lived `lax` cookie (`pending-cookie.ts`); the callback
(`/api/gbp/oauth/callback`) authorizes from the **server session and that
cookie**, never from query parameters. Only the refresh token is kept
(`GbpConnection`), AES-256-GCM encrypted with `GBP_TOKEN_ENCRYPTION_KEY`;
access tokens are minted per use. Losing the key just forces owners to
reconnect.

## Writing (`updateLocation`)

`PATCH /v1/locations/{id}?updateMask=profile.description,websiteUri,phoneNumbers.primaryPhone`
via the shared client. The body is built from a small domain patch
(`buildLocationPatch`; throws if it changes nothing), the resource name is
path-checked, and the response is schema-validated. A write response is **never**
treated as proof: the runner reads the listing back before saying *verified*.
Capability: `capabilities().writeProfile`.

## Reviews (My Business v4)

Sandbox and Google advertise `reviews` / `reviewReplies` on `capabilities()`.
The shared wire client implements:

- `listReviews(locationResourceName)` → domain `GbpReview[]`
- `replyToReview(reviewName, comment)` → PUT; submitted only; verify by re-listing
- `deleteReviewReply(reviewName)` → DELETE; same capability gate; verify by
  re-listing until `replyComment` is absent

`GbpLocation.placeId` comes from wire `metadata.placeId` and is stored on
`ChannelProfile.placeId` at import (and refreshed on review sync) for
write-a-review short links — never invented when missing.

Product path: [llm-and-agents](./llm-and-agents.md) (Reputation Agent) → action
spine `GBP_REVIEW_REPLY` → owner approval (or autopilot) → worker apply/verify.
Owner may edit (PUT again) or delete from Agent activity. Local replica still
returns unsupported for reviews (but fixtures include placeIds for local QR demos).

## Performance (Performance v1)

Sandbox and Google advertise `performance` on `capabilities()`. The shared client
calls `locations.fetchMultiDailyMetricsTimeSeries` on `performanceRoot`
(Google host vs sandbox API origin) and returns domain
`GbpPerformanceSnapshot` totals (calls, website clicks, directions, search/maps
impressions) for the last 28 UTC days.

Product path: [gbp-insights](./gbp-insights.md) → dashboard **Listing activity**
card (Suspense leaf). Local replica returns unsupported. Sandbox totals are
labelled test data.

## Opening hours (writeProfile)

`GbpLocation.regularHours` is read with the location `readMask`. Canonical hours
live on `Location.regularHours` (JSON). Detect adopts remote hours when the
profile has none; when the profile has hours that differ from Google, the action
spine proposes a `hours` field update (approve → `updateLocation` with
`regularHours` mask → verify).

**Open 24 hours (found on the real Sunrise Medical listing, 2026-11-26).** Google omits a zero, so midnight comes
as `openTime: {}`, and writes the end of the day as `closeTime: { hours: 24 }`. The parser used to accept only
hours 0 to 23, dropped every day, and the score said "no opening hours". Now a CLOSING time may be 24:00
(`asTimeOfDay(raw, endOfDay)` in `wire/map.ts`, `closeTimeSchema` in `business/hours.ts`); an opening time never
is, and 24:30 is refused. The hours editor (`business/hours-input.ts`) shows 24:00 as 00:00 because a browser
time picker cannot hold 24:00, and saves a same-day close at 00:00 back as 24:00 so an all-day day is never lost
on edit. Verified by reading the real listing (all seven days now map). The same read returns no `serviceItems`
for this listing, so "0 services" is what Google's API reports.

## Local posts + media (My Business v4)

Capabilities: `capabilities().posts`, `capabilities().postMedia`, `capabilities().media`.

| Backend | posts / postMedia / media |
| --- | --- |
| Local | `supported` — FoundNearBy in-memory mock stores |
| Sandbox | `supported` — **same FoundNearBy mocks** (hosted Sandbox API still 501s); still test data |
| Google | `supported` — shared wire client (`localPosts` + `media`) |

`postMedia` means a local post may carry one photo: `GbpLocalPostCreate.imageUrl`
(public https) is sent as `media: [{ mediaFormat: "PHOTO", sourceUrl }]` and read
back as `GbpLocalPost.imageUrl`. A backend without it throws
`GbpUnsupportedError`; it never drops the photo silently. Hosting the bytes is a
separate adapter: [post photos](./pilot-and-media.md#post-photos-imagestore-adapter).

`postEvents` means a post may be an `EVENT` or `OFFER`: `GbpLocalPostCreate.topicType`
plus `event` (title, start/end date, optional times) and, for offers, `offer`
(coupon code, https redeem link, terms). The wire client sends Google's
`event.schedule` / `offer` shape and refuses an event or offer without title and
dates before any request. All three backends declare `supported`; a backend that
does not throws `GbpUnsupportedError` (never a plain update). See
[offer and event posts](./pilot-and-media.md#offer-and-event-posts-and-review-to-post).

Contract: `createLocalPost` / `getLocalPost` / `listLocalPosts` and
`createMedia` / `getMedia` / `listMedia` / `deleteMedia`. Product paths:
`/posts` → `GBP_LOCAL_POST`, `/media` → `GBP_MEDIA_CREATE` → owner approve →
apply/verify jobs. Always require approval
([ADR 0011](../decisions/0011-star-gate-and-posts-manual.md),
[ADR 0013](../decisions/0013-media-mock-and-pilot-daily.md)).

**Env-only cutover:** set `GBP_PROVIDER=google` (+ `GBP_GOOGLE_OAUTH_*`). When
hosted Sandbox ships posts/media, remove mock branches inside `channels/gbp/`
only — product code unchanged. Details: [pilot-and-media](./pilot-and-media.md).

## Listing verification (voice of merchant)

Real Google refuses most public writes until the listing is verified. FoundNearBy
persists that status on `ChannelProfile.listingVerification` (from provider
`GbpLocation.verification` / wire `metadata.hasVoiceOfMerchant`):

| Value | Meaning | Write behaviour |
| --- | --- | --- |
| `VERIFIED` | Google reports voice-of-merchant | Writes allowed |
| `UNVERIFIED` | Google reports not verified | Approve / auto-approve / apply / delete-reply **blocked** for real Google |
| `UNKNOWN` | Not read yet | Soft-allow (do not block before the first read) |

Test backends (`sandbox:` / `local:` external ids) **never** block, even when
fixtures say unverified — they are not real Google evidence.

**Where it is set:** Google import, `gbp.detect` (and refresh), and the owner
“I've verified — check again” action (`refreshListingVerification`).

**UX:** Calm setup cue (count **1**, not an error alert) on Home banner +
Needs-you row, Account (Google card + `#google-listing`), Action detail, and
Content calendar. Primary CTA opens Google Business Manager; secondary re-reads
status. Server actions still refuse writes even if the banner is skipped.

**Check again with no Google link:** if the organization has no stored grant (never connected in this
database, revoked, or expired), the action redirects to `/dashboard?verify=reconnect` and the banner
shows “Google is not connected” with a one-tap **Reconnect Google** (starts consent through
`startGoogleImportAction`). Other Google failures keep `?verify=error` (“try again in a moment”). The
dashboard's live verification-state read logs this handled failure with `logExpectedFailure` (a warning),
never `console.error`, so the dev error overlay does not fire.

Code: `src/server/channels/gbp/listing-verification.ts`,
`listing-verification-actions.ts`, `src/components/business/verify-listing-banner.tsx`.

### Verify first (ADR 0032)

An unverified real-Google listing **pauses every Google feature**; only the listing read, the
verification check and database-only sync keep running. One helper decides:
`googleAccess(businessId)` in `google-access.ts` (call it at every place that would use Google for
the business). Paused today: Performance read, post autopilot, review sync, the detect job's
suggestions and AI drafts, the categories / attributes / photos cards, AI attribute suggestion and
proposal. The red card (`verify-listing-banner.tsx`, wording from `verify-cue.ts`) shows until
Google says verified.

The reason comes live from the Verifications API (`getVerificationState`, wire
`VoiceOfMerchantState`, mapped by `toVerificationState`): verified, needs_verification,
verification_pending, under_review, duplicate, suspended, disabled, unknown. Local and sandbox
providers answer `unknown`.

Found on the real account (2026-11-20): an unverified listing sends `metadata` **without**
`hasVoiceOfMerchant` (Google omits a false boolean), so a metadata block with no field reads
"unverified", and no block at all stays "unknown".

### Services Google published itself

`locations.getGoogleUpdated` (read mask `serviceItems`) returns what users and other sources
published; those services are not in the owner's `serviceItems`. We call it only when
`metadata.hasGoogleUpdated` is true and merge the names into `GbpLocation.serviceNames`
(structured ids resolved through the primary AND additional categories). `unreviewedGoogleUpdates`
lists the differing fields. While `serviceItems` is among them the detect job proposes no services
and `updateLocation` refuses an `addServices` write (fails closed on a failed check; a 404 means
nothing waiting).

## Going live on real Google (env only)

1. In the Google Cloud project that Google approved, create an OAuth client
   (Web application) with the callback as an authorized redirect URI.
2. Set `GBP_GOOGLE_OAUTH_CLIENT_ID`, `GBP_GOOGLE_OAUTH_CLIENT_SECRET`,
   `GBP_GOOGLE_OAUTH_REDIRECT_URI`, keep `GBP_TOKEN_ENCRYPTION_KEY`, and set
   `GBP_PROVIDER=google`. (The sandbox equivalents are `GBP_SANDBOX_OAUTH_*`,
   or the dev-only shared `GBP_SANDBOX_API_TOKEN`.)
3. Restart. Owners connect again on Google's consent screen (sandbox grants are
   never reused).

Variables are documented inline in `.env.example`.

## Adding a capability or backend

- **New capability:** extend the contract first (`GbpProvider` method plus a
  `GbpCapabilities` entry), implement it once in the shared client/provider, then
  give every backend its own `capabilities()` truth and a test case, including
  the `unsupported` answer.
- **New backend:** a config reader plus identity, reusing `OAuthGbpProvider` and
  `wire/`. Do not copy the provider class.

## Tests

`describe.each` runs the same flow tests against every backend
(`__tests__/unit/server/channels/gbp/oauth/provider.test.ts`);
`factory.test.ts` proves the swap (same class, only id and `isSandbox` differ,
fail-closed on partial env); plus `wire/client`, `wire/map`, `pkce`, `callback`,
`connection`, `managed-providers`, `listing-verification` (UNVERIFIED blocks only
real Google) and the `local/replica` fixtures.
