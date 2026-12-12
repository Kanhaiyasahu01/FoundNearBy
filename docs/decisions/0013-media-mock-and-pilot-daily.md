# 0013. Media on Provider Adapter (with FoundNearBy mock) + Pilot daily cadence

Status: Accepted
Date: 2026-11-16

## Context

Owners need photo uploads and a continuous “Pilot” that checks the listing daily
(a leading competitor / OpenGMB-style). Hosted GBP Sandbox still returns 501 for posts/media.
Real Google supports media via My Business v4; product must not branch on
provider id.

## Decision

1. Extend `GbpProvider` with `createMedia` / `getMedia` / `listMedia` / `deleteMedia`.
2. **Local** and **Sandbox** use FoundNearBy in-memory mock stores for posts and
   media (`local/posts-store`, `local/media-store`) while `isSandbox` stays true.
3. **Google** uses the shared wire client (env-only swap: `GBP_PROVIDER=google`
   + OAuth env). No product-code change.
4. Media creates are `ActionType.GBP_MEDIA_CREATE`, always owner-approved, then
   apply/verify jobs — same spine as posts.
5. Cron fans out `pilot.daily` (~24h): queue GBP detect + review sync, write an
   `AgentRun` attention summary. Never auto-publishes.

## Options considered

- Leave sandbox posts/media `unsupported` forever — rejected; blocks E2E on the
  common sandbox path.
- Fake sandbox API HTTP — rejected; keep mocks inside the adapter layer.
- Auto-approve media — rejected; brand-visible like posts.

## Consequences

- Capabilities matrix: local + sandbox advertise `posts`/`media` supported via
  mock; Google via wire.
- When hosted Sandbox ships APIs, remove mock branches inside `oauth/provider`
  / `sandbox/provider` only — product stays unchanged.
- Docs: [gbp-channel](../modules/gbp-channel.md), [pilot](../modules/pilot-and-media.md).
