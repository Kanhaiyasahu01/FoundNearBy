# 0015. Post autopilot: top-up scheduler on the existing spine

Status: Accepted
Date: 2026-11-16

## Context

a leading competitor / a leading competitor can write and schedule Google posts without the owner doing it
each time. FoundNearBy already has the pieces (AI drafting, scheduled posts, the
approve -> apply -> verify spine, per-type automation policy, the provider
adapter). We need the *automatic* layer without opening a second path to Google
and without making the sandbox a special case.

## Decision

1. **Settings** live on `Business.postAutomation` (JSON: on/off, cadence, local
   hour, time zone, posts kept ahead, optional topic) plus
   `Business.lastPostAutopilotAt`. Unreadable JSON = off.
2. **Top-up, not a calendar rule.** The `posts.autopilot` job counts pending
   future posts and creates only the missing ones, each one cadence step after
   the last. Running it twice is a no-op; a removed post is refilled. Slot-derived
   batch keys make a repeated plan impossible to store twice.
3. **Same spine.** Output is ordinary `GBP_LOCAL_POST` actions
   (`proposedBy: "agent"`), approved by the owner or, only when the owner turns on
   `GBP_LOCAL_POST: AUTO_APPROVE` (a separate consent from the schedule), by
   `maybeAutoApproveActions` using the same `freezeLocalPost` guardrails and
   delayed apply as a human approval.
4. **Provider adapter only.** The job asks `getGbpProvider().capabilities().posts`
   and uses `GbpProvider` through the existing apply job. No provider names or
   sandbox flags appear in the autopilot code, so switching to real Google stays
   an env change.
5. **Bounded.** At most 4 posts ahead; paused while 6 or more wait for the
   owner; shares the 10-per-day AI drafting cap; runs on the daily Pilot tick
   (and once, deduped per minute, when settings are saved).

## Options considered

- **Fixed recurring series on save** - simple, but it expires, can't be refilled
  and ignores deleted posts. Rejected.
- **Auto-publish without actions** - skips audit and read-back. Rejected.
- **Separate table for settings** - more schema for six fields; JSON on `Business`
  matches `automationPolicy`. Chosen.

## Consequences

- A third governed action type (`GBP_LOCAL_POST`) changes the automation score
  denominator (one of three types on = 33%).
- Scheduled times live inside the action JSON, so the planner reads a bounded
  window (60 newest pending posts) and filters in code.
- A post still waiting for approval after its time sends right away when
  approved (existing behaviour); the "6 waiting" pause limits how many pile up.
