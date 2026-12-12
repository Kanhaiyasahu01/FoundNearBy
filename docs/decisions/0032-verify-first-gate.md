# 0032. Verify first: an unverified listing pauses everything that uses Google

Status: Accepted (product owner request, 2026-11-20: "for an unverified business, Verify your
business should be the first step, before accessing the Google Business Profile API ... still we
can give access to some features like tools ... but users stop using APIs or features for an
unverified user"). Builds on [ADR 0031](./0031-google-is-the-source-of-truth.md); the approval
rules of [ADR 0027](./0027-critical-changes-always-ask.md) are unchanged.
Date: 2026-11-20

## Context

Seen on the real account: Sunrise Medical Store is not verified. Every Google feature we ran for it
either failed (the Performance API refuses an unverified listing, `GbpAuthError` on each Home
load) or produced noise (post and reply jobs, AI drafts, suggestions built on data Google will
not accept writes for). Separately, Green Leaf Center (verified) showed "add your services" even
though Google already listed nine of them.

What the research found (vendor-reported; what a leading competitor does for an unverified listing is not
documented in anything we could read):

- Uberall and Birdeye require a verified listing at connect time. Google only allows partner-
  initiated verification on the owner's direct request.
- Google's Verifications API (`VoiceOfMerchantState`) answers with our existing token and says
  exactly why a listing is not in good standing: verify, wait, ownership conflict, or guidelines.
- `locations.getGoogleUpdated` returns what Google itself published (from users and other
  sources). These services are **not** in the owner's own `serviceItems`, so a list that looks
  empty can still show services on Google, and a whole-list write could replace them.
- Google omits a false boolean from its JSON: an unverified listing sends `metadata` without
  `hasVoiceOfMerchant`. We used to read that as "unknown".

## Decision

1. **One rule, one helper.** `googleAccess(businessId)` (`channels/gbp/google-access.ts`) says
   whether FoundNearBy may use Google for a business. A listing Google reports as unverified is
   paused; verified, unknown and test-backend listings are allowed (we never block on a guess).
2. **What pauses:** the Performance read, post autopilot, review sync, the detect job's
   suggestions and AI drafting, the Google categories, attributes and photos cards, and the AI
   attribute suggestion and proposal. **What keeps running:** the listing read and the
   verification check (that is how we notice it became verified), database-only sync of the
   working copy, and every tool that does not need Google. Writes were already refused by the
   listing gate (`isListingWriteBlocked`).
3. **Verification is step 1 in the UI.** A red, state-aware card above the Home hero and a red
   chip beside "Edit profile" until the listing is verified. The wording comes from the live
   Voice of Merchant state (needs verification, code sent, under review, duplicate, suspended,
   disabled); suspended and disabled point to Google Support, because verifying cannot fix them.
   A stale stored status never wins over a live "verified" read.
4. **Owner-initiated, on Google.** For now the card links to Google's verify page. Starting
   verification inside FoundNearBy (Verifications API: fetch options, verify, complete) is a
   later slice: it sends a real code or postcard, so it needs the owner's go-ahead to test.
5. **Services read what Google shows.** The service names on `GbpLocation` are the owner's own
   plus Google's published ones (`getGoogleUpdated`), with structured services resolved through
   the primary and additional categories. The detect job proposes no services while Google has
   service updates the owner has not reviewed, and the wire client refuses a services write in
   that state (and when the check itself fails: it fails closed; only a 404 counts as "nothing
   waiting").

## Consequences

- An unverified owner sees one clear next step instead of a dashboard full of failing features.
- A verified listing that suddenly flips to unverified pauses itself on the next check, and
  resumes by itself once Google says verified.
- `getVerificationState` is a new provider method; the local and sandbox providers answer
  `unknown`, so nothing pauses on a test backend.
- Cost: one extra Google read per listing that has Google updates, and one Verifications call per
  check.
- Not claimed: parity with a leading competitor's behaviour on unverified listings (undocumented).
