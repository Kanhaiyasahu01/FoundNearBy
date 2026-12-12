# Booking and ordering links (Place Actions)

2026-11-25. The owner can add a **booking or ordering link** to the listing (Google shows it as a
button such as Book or Order online), through the usual approval path. It is the fourth write kind
after profile fields, review replies, posts and photos. Code: `src/server/placeactions/`.

## What Google allows (read on 2026-11-25)

- A separate API, `mybusinessplaceactions.googleapis.com` (scope `business.manage`). It is **enabled
  and reachable for our Google project** (probed read-only on real Google). Config key
  `placeActionsRoot`.
- Seven link types: appointment, online appointment, dining reservation, food ordering, food
  delivery, food takeout, shop online. **Which of them one listing may have is decided by Google at run
  time** (`placeActionTypeMetadata.list` filtered by `location=locations/{id}`); the list is empty for
  most listings. Verified on real Google: **Green Leaf Center is offered none; Sunrise Medical Store is
  offered only "shop online"** (and is unverified). Neither has a link today. Because of that, **a real
  send has not been proven**; it needs a verified restaurant, salon, clinic or shop listing that Google
  offers a type for.
- A link has a type, an address (`uri`), and `isPreferred` (one per type; a new preferred link replaces
  the current one). The same (address, type, listing) cannot be added twice. Partner links (for example
  Reserve with Google, `AGGREGATOR_3P`) are not editable by us.
- Not built, on purpose: edit and delete a link (create only, one slice).

## How it works

1. **The card** (Business page, "Booking and ordering buttons", `components/business/google-links-card.tsx`)
   reads the offered types and the links live (`loadPlaceActions`, never stored). With no offered type it
   says so calmly; a listing pending verification gets the usual "verify first" note; a backend without
   Place Actions shows nothing. One small form per offered type.
2. **Propose** (`proposePlaceActionLink`): checks the address (public https only, via the shared
   `isPublicHttpsUrl`), that Google offers this listing that type **right now**, and that the link is not
   already there; then creates ONE `GBP_PLACE_ACTION_LINK` action awaiting approval. The key is the type
   plus the normalised address, so a double tap opens the same action.
3. **Approve**: the approval screen shows "Link we will add" and one Approve button (nothing to edit); the
   proposal is frozen as the only thing the worker may send. **Never automatic** (ADR 0027: only review
   replies can auto-send).
4. **Apply** (`gbp.placeaction.apply`): re-checks eligibility (categories change), then **lists the links
   first**: if Google already has this exact link (an earlier send whose answer was lost) it is treated as
   added and never created twice. The create is not retried by the adapter on a server error. The new
   link is marked **preferred only when the listing has no link of that type yet**, so a partner's
   booking link keeps its place.
5. **Verify** (`gbp.placeaction.verify`): lists the links again; VERIFIED when the same link (type plus
   address, ignoring the host's case, a trailing slash and a default port) is there.

Provider methods: `listPlaceActionTypes`, `listPlaceActionLinks`, `createPlaceActionLink`, gated by the
`placeActions` capability (supported on Google; the sandbox and the local replica say unsupported and do
not invent data). The live check (`npm run gbp:live-check`) prints the offered types and the link count,
never an address.

## Tests

`unit/server/placeactions/model.test.ts` (address comparison, the preferred rule, the card's rows, the
stored link), `unit/server/channels/gbp/wire/client.test.ts` (the three calls: filter, paging, flags,
create body, no retry on a 5xx, refusals), `integration/db/place-action-link.test.ts` (propose, refuse,
double tap, send as preferred, keep a partner's main link, already-there, no longer offered, retry,
never automatic) against Postgres with an in-memory fake of Google.
