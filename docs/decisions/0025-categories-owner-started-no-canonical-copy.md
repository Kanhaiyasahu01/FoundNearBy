# 0025. Categories are owner-started actions with no canonical copy

Status: Accepted (design agreed 2026-11-19; the approval flow is built in the next slice)
Date: 2026-11-19

## Context

[ADR 0002](./0002-canonical-profile-source-of-truth.md) makes the FoundNearBy profile the source of
truth and lets detection propose changes that make Google match it. Categories do not fit:

- `Business.category` is text from FoundNearBy's own catalog, not a Google category id
  (`categories/gcid:pharmacy`), so the two cannot be compared.
- Google keeps a primary plus up to nine additional categories. A stored copy compared by
  detection would suggest undoing every edit the owner makes directly on Google, and under
  autopilot that becomes an automatic revert, which Google's policy does not allow
  (roadmap F6).
- Verified on real Google 2026-11-19: `locations.patch` refuses the primary or the additional
  categories on their own ("primary or additional categories cannot be updated independently"),
  so every write must carry the whole block, including the current primary.

## Decision

1. Categories are **owner-started** actions. The owner picks categories in the app; the action's
   value is the full set they want, and `current` is what Google showed when the action was made.
   Nothing about categories is stored in the canonical profile, and detection never proposes them
   (it must not list categories among the fields it "checks", or it would close the owner's
   pending action).
2. The write rebuilds the block on the server from a fresh read, then applies the owner's change:
   a change to the additional categories re-sends the **current primary**, never one taken from the
   browser.
3. Changing the **primary** category needs a separate, explicit confirmation carried in the approved
   payload, and is never auto-approved whatever the automation policy says. Approval and the apply
   job both refuse it without that confirmation. (Built in slice 3.)
4. Read-back verifies by comparing category ids as a set.
5. `Business.category` is left alone. Capability `categories` covers reading and searching; writing
   also needs `writeProfile`. The hosted sandbox answers `unsupported` until its endpoints are verified.

## Consequences

- No schema migration, and no automatic re-detection loop that could fight the owner.
- Brand-new businesses have no Google categories until the owner picks them (or imports from Google,
  which already reads the primary's display name).
- Category choice later feeds services and attributes (F3, F4): the confirmation screen must warn
  that services and attributes tied to the old primary may change.
- AI-proposed categories wait for the competitor benchmark (F12).
