# 0011. Star-gated review autopilot and manual Google posts

Status: Accepted
Date: 2026-11-16

## Context

Owners want autopilot for routine 4–5★ thank-you replies, but low-star replies
and Google posts can harm reputation if sent without a person. The GBP Provider
Adapter already gates capabilities; Sandbox cannot create posts (API gap).

## Decision

1. When review-reply policy is `AUTO_APPROVE`, auto-send only if `starRating >= 4`.
   Ratings 1–3 and unrated always stay awaiting approval (hard rule).
2. Deterministic reply (and post summary) guardrails run before approve and again
   before the provider write; blocked text never reaches Google.
3. Google local posts are an `ActionType` (`GBP_LOCAL_POST`) that **always**
   requires owner approval. Adapter: Local in-memory posts for offline E2E;
   Google wire for live; Sandbox remains `posts: unsupported` with Soon UI.

## Options considered

- Per-star threshold UI (4 vs 5 picker) — deferred; fixed 4+ keeps phone Automation simple.
- Auto-approve posts — rejected; posts are brand-visible and always manual in v1.
- Fake sandbox post success — rejected; dishonest vs Provider Adapter rules.

## Consequences

- Automation copy must explain the 4–5★ rule.
- `/posts` is capability-gated; Sandbox owners keep Soon until the backend supports posts.
- Product docs describe FoundNearBy behaviour only — no third-party product names in `src/` or module docs.
