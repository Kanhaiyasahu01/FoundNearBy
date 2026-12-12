# 0023. Error boundaries for crashes; return values for expected soft fails

Status: Accepted
Date: 2026-11-18

## Context

Channel reads (GBP Performance, reviews, LLM) often fail for reasons outside
our control. Logging those with `console.error` made Next.js show a red
"Console Error" overlay even when the UI already failed soft. We also had no
App Router `error.tsx` / `global-error.tsx`, so a real throw blanked the page.

## Decision

1. **Unexpected throws** → App Router error boundaries:
   - `src/app/error.tsx`, `src/app/(app)/error.tsx`, `src/app/(focused)/error.tsx`
   - `src/app/global-error.tsx` for root-layout failures
   - Leaf isolation via Next `catchError` (`InsightSegmentBoundary`) so one
     Home insight tile cannot take down the dashboard
2. **Expected soft fails** (provider down, auth expired, capability off) →
   **return values** (`status: "ok" | "unavailable" | "failed"`), never throw
   into a route boundary. Log with `logExpectedFailure` (`console.warn` +
   `error.name` only) so DevTools does not treat them as crashes.
3. Owner copy is calm and actionable; never stack traces or raw API bodies.

## Consequences

- Soft dashboard leaves stay honest without scary overlays.
- Real bugs still get Try again / Go home recovery UI.
- New soft-fail leaves should follow the same Result pattern; do not
  `console.error` expected channel failures.
