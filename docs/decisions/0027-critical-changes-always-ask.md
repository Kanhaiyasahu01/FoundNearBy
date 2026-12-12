# 0027. Critical changes always ask the owner, even in automation mode

Status: Accepted (rule given by the product owner 2026-11-19)
Date: 2026-11-19

## Context

[ADR 0008](./0008-automation-policy-per-action-type.md) let each business set any action type
to AUTO_APPROVE (autopilot). In practice that meant profile updates and posts
could go public on Google with nobody clicking: both real businesses had profile updates, replies
and posts set to auto-approve. As the product grows past review replies (categories, services,
photos, descriptions) the cost of one wrong automatic change grows with it, and a Google listing
is how customers find and reach the business.

The owner's rule: things done by AI agents need approval; if the owner does something manually,
no separate approval step is needed; and in automation mode, critical things still ask.

## Decision

1. **Critical changes always wait for the owner**, whatever the automation settings say. Critical
   is: every Google **profile** change (categories, services, phone, website, opening hours,
   description), every public **post, offer or event**, every **photo**, and every **delete** (a
   reply or a photo).
2. **Only review replies can run on their own**, and only the safe ones: with the switch on,
   4-5 star replies that pass the guardrails send automatically; 1-3 star and unrated replies
   still wait (review-auto-approve).
3. **Enforced in one place.** `parseAutomationPolicy` forces critical types to REQUIRE_APPROVAL
   even if an older setting stored AUTO_APPROVE, and `isAutoApprove` returns false for them, so
   every reader (the auto-approver, post autopilot, the dashboard score, the settings screen) sees
   the same effective rule. No data migration is needed: stored values are simply ignored.
4. **AI drafts, the owner decides.** Agent-made proposals (detected differences, AI descriptions,
   AI replies, autopilot posts) wait as `AWAITING_APPROVAL` actions. Post autopilot keeps
   drafting and scheduling, and a whole batch can be approved with one tap
   (`approvePostSeriesAction`).
5. **Manual owner edits** need at most one confirm tap, never a separate review workflow: the
   owner's own edit is the intent; the confirm is the one tap that sends it to Google.

## Consequences

- Post autopilot no longer sends by itself; the owner approves each batch. The Automation screen
  has one switch (review replies) and lists the always-asks items, so the rule is visible.
- The automation score on the dashboard counts only what can be automated.
- A future per-type opt-in (for example for descriptions) would be a new decision that changes
  `AUTOMATABLE_ACTION_TYPES`, with its own record.
- Existing tests that assumed auto-approved posts or profile updates now assert the opposite.
- The owner's one-tap confirm for manual profile edits is built separately (see the roadmap).
