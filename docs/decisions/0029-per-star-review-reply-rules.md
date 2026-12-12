# 0029. Per-star review reply rules

Status: Accepted (design agreed 2026-11-19)
Date: 2026-11-19

## Context

Today one switch (`automationPolicy.GBP_REVIEW_REPLY`) lets 4 and 5 star replies send on their own,
and everything else waits ([ADR 0011](./0011-star-gate-and-posts-manual.md)). Competitors let the owner
choose per star rating: AI automatic, AI with approval, a saved template, or ignore (a leading competitor, Falcon
Agent). [ADR 0027](./0027-critical-changes-always-ask.md) made review replies the only thing that may
run without a tap, and said 1-3 star and unrated replies always wait.

Risks found while designing it:

- With the AI off the sync writes a generic stub reply, and the old auto path did not check where
  the text came from, so a stub could be auto-sent.
- Every sync pushes the still-waiting drafts back through the auto-approver, so switching a rule
  on would publish the whole old backlog.
- The Home "Needs you" feed is built from actions, so "ignore" (no action) would hide a bad review.

## Decision

1. **One rule per star rating** (`Business.reviewReplyRules`, additive JSON column) with a mode,
   an optional template, and a one-line tone note for the AI:
   - `AI_AUTO`: the AI drafts; for 4-5 stars it is sent without a tap.
   - `AI_APPROVAL`: the AI drafts, the owner approves. The default.
   - `TEMPLATE`: the owner's own saved reply. Sent without a tap for 4-5 stars; for 1-3 stars it is
     only a draft the owner approves.
   - `IGNORE`: no draft. 4-5 stars only.
2. **1-3 star and unrated replies never send without a tap and are never ignored.** There is no
   opt-in. This is enforced when rules are saved and again when they are read, so a hand-edited row
   cannot break it, and again at send time (`sendsWithoutTap`).
3. **Nothing saved means nothing changes.** With no saved rules they are derived from the old switch
   (4-5 stars automatic when it is on), so existing businesses behave exactly as before.
4. **A reply is auto-sent only if its text came from what the rule promises**: an AI draft for
   `AI_AUTO`, the owner's template for `TEMPLATE`. Each reply records its `replySource`
   (`ai`, `template`, `stub`); a stub is never auto-sent. A template rule whose template is gone
   falls back to an AI draft that waits.
5. **No backlog sweep.** Saved rules only apply to replies created after the owner last saved them
   (`updatedAt`), so switching a rule on never publishes drafts that were already waiting.
6. **Guardrails still apply** to every automatic send (category packs, links, offers); a blocked
   text stays for the owner. The duplicate-reply check is not run on the automatic path, so a
   template sent automatically repeats the same text by design.
7. **Tone notes are style hints, not instructions**: one line, at most 200 characters, passed in the
   user message of the draft request ("tone and wording only"). The system rules and guardrails win.
8. **Per location** comes from ADR 0024: each location is its own business, so each has its own rules.

## Consequences

- Owners get a leading competitor-level control per star without weakening the 1-3 star rule.
- The old Automation switch stays as the default source until the per-star settings screen replaces
  it (next slice).
- An owner who wants 1-3 star auto-replies would need a new decision that supersedes this one and
  ADR 0027, with explicit consent recorded.
- The old helper `shouldAutoApproveReviewReply` is removed; the rules module replaces it.
