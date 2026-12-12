# GBP Performance insights

**Purpose:** show honest listing activity (calls, clicks, directions,
impressions) from the Business Profile Performance API through the
[GBP Provider Adapter](./gbp-channel.md). Read-only; no approval spine.

**Code:** `src/server/gbp-insights/`, dashboard card
`src/components/dashboard/performance-card.tsx`.

## How it works

1. Dashboard Suspense leaf calls `loadPerformanceInsights(businessId)`.
2. `loadGbpTarget` + `resolveGbpRead` (no write capability required).
3. If `capabilities().performance !== "supported"`, the card is omitted.
4. Provider `getPerformance` → wire
   `fetchMultiDailyMetricsTimeSeries` → domain totals for the last 28 UTC days.
5. UI labels sandbox / local with “not real Google”.
6. A second read for the 28 days before (`previousPerformanceRange`, in parallel) feeds the
   "vs previous 28 days" change on Home (`describeMetricChange`); if it fails the numbers show
   without a change. Home now renders these in `home-numbers.tsx`
   ([optimization-score](./optimization-score.md)); `performance-card.tsx` remains on Reports.

## Search keywords ("What people searched to find you")

2026-11-25. A card on the **Reports** page (`components/reports/search-keywords-card.tsx`) lists the
phrases people searched before seeing the listing, from Google's Performance API
`locations.searchkeywords.impressions.monthly.list` (`provider.getSearchKeywords`, gated by the same
`performance` capability). It asks for the **last three complete months** (the current month is left
out: Google fills a month in after it ends; `keywords-model.ts`), follows up to five pages of 100, and
shows the top 12: exact counts first (largest first, with a bar), then phrases Google reports only as
**"fewer than N"** (a ceiling, never a count). It is **read live and never stored** (Google's content
rule), soft-fails like the activity card, and says why when the listing is unverified, unlinked or has no
phrases yet. The query uses the reference's snake_case names (`monthlyRange.start_month.year`). The
local replica refuses it rather than inventing phrases. **Proven read:** the live check
(`npm run gbp:live-check`) returned 3 phrases, all "below a threshold", for Green Leaf Center on
2026-11-25; the check prints counts only, never a phrase. Why it matters: it shows the owner what
brings visits, with no paid rank provider, and the phrases are ideas for posts and the description.

## Failure modes

| Situation | Behaviour |
| --- | --- |
| No linked listing / provider off | Card shows calm “when linked” empty copy (`status: "unavailable"`) |
| Capability unsupported (local replica) | Same unavailable card |
| Provider HTTP / auth error | `status: "failed"` with owner-safe message; logged via `logExpectedFailure` (`console.warn` + error name). Does **not** throw into a route error boundary or trip the Next “Console Error” overlay |
| Unexpected throw inside the leaf | Isolated by `InsightSegmentBoundary` (`catchError`); other Home cards stay up |

Route-level crashes use `error.tsx` / `global-error.tsx` — see
[ADR 0023](../decisions/0023-error-boundaries-and-soft-fails.md).

## Tests

`unit/server/gbp-insights/access.test.ts` (date window),
`unit/server/gbp-insights/failure-message.test.ts` (owner copy),
`unit/lib/safe-log.test.ts`,
`unit/server/channels/gbp/wire/client.test.ts` (performance sum).
