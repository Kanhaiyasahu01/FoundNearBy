# 0047: Stripe Checkout in test mode, paywall on approvals

**Status:** accepted, 2026-12-12.

## Context

The product needs a clear path to money that a reviewer can try without paying.

## Decision

- Stripe hosted Checkout, called over REST with no SDK. Only test keys are accepted.
- One subscription per organization (`OrgSubscription`).
- The paywall is on approving a change, after 3 free ones, so the owner sees drafts, score and findings first.

## Consequences

Taking real money needs a deliberate change to the key check, and a Stripe account that may charge in USD from
India, which is invite-only today.
