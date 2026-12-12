# 0017. ImageStore adapter for post photos (Cloudinary demo, S3/R2 later)

Status: Accepted
Date: 2026-11-16

## Context

Owners want a photo on a Google post. Google's `localPosts` API takes no image
bytes: `media[].sourceUrl` must be a public https URL that Google fetches itself
(JPG/PNG, 10 KB to 5 MB, short edge at least 250px, 4:3 recommended). So an
upload from a phone has to be hosted somewhere first. We want a free demo host
now and a production host later without touching product code, the same way the
GBP backend swaps by env ([ADR 0001](./0001-gbp-provider-adapter.md)).

## Decision

1. **A separate `ImageStore` adapter** (`src/server/images/`). Hosting is not a
   GBP concern, so it is its own contract: `upload(bytes, contentType, folder)`
   returns a public https URL. `getImageStore()` is the only reader of
   `IMAGE_STORE`; unset, unknown or partial config returns null (fail closed).
2. **Cloudinary first.** Signed server-side upload with the API secret (SHA-1
   signature, no SDK, fixed API host in code). The incoming transformation
   (`c_limit,w_1600,h_1600,q_auto:good`) only shrinks, so files stay under
   Google's 5 MB cap and the owner's framing is kept (Google does the 4:3 crop).
   S3/R2 will be one more case in the factory.
3. **GBP contract extended first**: new capability `postMedia`, optional
   `imageUrl` on `GbpLocalPostCreate`, `imageUrl` on `GbpLocalPost`. Backends
   answer honestly; a backend that cannot attach photos throws
   `GbpUnsupportedError`. The apply job fails the action rather than sending the
   text alone.
4. **Paste a link always works.** Without a configured store the composer offers
   only "paste a photo link"; the post pipeline is identical.
5. **The photo is frozen with the text.** `imageUrl` lives in the proposal and in
   the approved snapshot, so the owner approves exactly what is sent. Verify
   needs the read-back to show a photo; it compares presence, not URL, because
   Google re-hosts the image.
6. **Upload is a route handler**, not a server action (body size). Identity and
   tenant come from the session; same-origin only; type and size come from the
   bytes (magic numbers, PNG/JPEG header dimensions), never the client.
7. **`ImageAsset` table** records each upload per business: a rolling 20 per day
   cap (shared storage is a cost), a "recent photos" row for reuse, and the
   store-side `ref` for later cleanup.

## Options considered

- **Put bytes in Postgres or on local disk** - breaks the "media in object
  storage" rule and cannot be fetched by Google from a laptop. Rejected.
- **Let each GBP backend host images** - mixes two jobs and forces a hosting
  decision into the Google adapter. Rejected.
- **Unsigned Cloudinary preset from the browser** - exposes an upload endpoint
  anyone can abuse against our quota, and skips our validation. Rejected.
- **Cloudinary SDK** - an extra dependency for one signed POST. Rejected.

## Consequences

- Demo hosting is free but small (25 credits a month); the per-business daily
  cap and 1600px shrink keep use modest. Production should move to S3/R2 behind
  the same adapter, or keep Cloudinary on a paid plan.
- Uploaded photos are public by URL (Google needs that). Do not offer this for
  private images.
- Nothing deletes uploaded assets yet (`ImageAsset.ref` is stored for it). Posts
  that failed or were dismissed leave an orphan until a cleanup job exists.
- Revisit: cleanup job, S3/R2 backend, reuse in the Photos tool and autopilot,
  EXIF/geotag handling, offer/event posts that need an image.
