# Reports

**Purpose:** show an owner what FoundNearBy actually did for them, honestly:
counts of review replies, posts, profile updates and photos, split by how far
each got, plus Google listing activity when the backend can provide it.

**Code:** `src/server/reports/` (domain), `src/components/reports/reports-view.tsx`,
route `/tools/reports` (Tools → Grow → Reports).

## How it works

1. `/tools/reports?range=today|7|28` (`parseReportRange`; anything else = 7; an old `range=30` link opens 28).
   **Today** is since midnight in the business's own time zone (`loadPostAutopilot` -> `config.timeZone`, India for
   most owners) and is compared with yesterday; 7 and 28 count back from now and compare with the same number of
   days before. `reportWindow` (pure) gives `{since, priorSince}`.
2. `loadActivityReport(businessId, since)`: one Prisma `groupBy` over `Action`
   by `type, status, autoApproved` where `createdAt >= since`, scoped to
   the business resolved from the server session. One DB round trip.
3. `buildActivityReport` (pure) folds groups into lines per kind of work.
4. Customers on Google reuse `PerformanceCard` (GBP Performance) in its own Suspense leaf, so a slow Google call
   never delays the report. Google reports these numbers a few days late and by whole UTC days up to yesterday, so
   7 and 28 show the last 7 or 28 whole days (`defaultPerformanceRange(now, days)`, compared with the same number
   before via `previousPerformanceRange`) and **Today shows a plain note, not zeros** that would read as "nobody
   found you". Search phrases stay monthly.

## Monthly report with maps

The Monthly report tab (`/tools/updates?kind=monthly`) shows an in-app report above the email preview
(`components/reports/monthly-report.tsx`, numbers in `updates/report-model.ts`): calls, directions and website clicks as
a percentage against the month before, the Maps ranking before and after per keyword, and the work completed. The maps
come from the Local Intelligence module (`local-intel-app/report.ts`); see [local-intel](./local-intel.md), "The monthly
report". A row of past months (`?month=YYYY-MM`) opens any earlier complete month back to the first scan (the shared loader
`loadUpdateInput` takes an optional named month, built on `monthlyWindowFor`). The email itself is unchanged: it cannot hold the maps.

## Review analytics

`gbp.reviews.sync` now also mirrors every listing review into the `Review`
table (`reputation/review-store.ts`): one read, one `createMany` for new
reviews, one transaction of updates only for reviews whose content changed
(pure diff in `review-snapshot.ts`). A snapshot failure is logged by error name
and never blocks drafting replies. Reviews without a readable create time are
skipped; nothing is invented.

`loadReviewAnalytics` (`reports/review-analytics.ts`) runs four parallel reads
for the window: star `groupBy`, prior-window average, replied count, and a
bounded sample (200) of review-to-reply gaps. `buildReviewAnalytics` (pure)
produces average rating (1 decimal), change vs the previous equal window, a
fixed 5-row distribution, % replied, and median reply time with its sample size.

## Enquiries

`loadEnquiryReportStats` (`enquiries/store.ts`) runs two parallel reads for the
same window: `Lead` counts by status and the sum of `EnquiryClickDaily.count`.
The Reports page shows form enquiries and WhatsApp taps separately — a tap is
never a lead ([enquiries](./enquiries.md), [ADR 0019](../decisions/0019-enquiry-capture.md)).

Honesty notes:
- "Typical reply time" is review `createTime` → the reply's last `updateTime`
  from Google, so an edited reply shifts it. Negative gaps are dropped.
- Only reviews written in the window are counted (it is *new* reviews, not the
  all-time rating).
- Rows from a test backend set `Review.isTestData`; the card shows **Test data**.
- History starts at the first sync after this shipped; it is not back-filled
  beyond what the provider returns.

## Honesty rules (tested)

- **Confirmed** = `VERIFIED` only (read back from Google).
- `SUBMITTED` is shown as **Sent, confirming**; approved/running as **Queued**;
  drafts as **Needs you**; failures as **Failed**; dismissed work is hidden.
- The "approved by you / by autopilot" split counts only work that reached
  Google (sent or confirmed).
- Listing activity is labelled as test data on sandbox/local backends.

## Failure modes

| Situation | Behaviour |
| --- | --- |
| No activity in window | Empty state, no zero table |
| Performance unsupported / call fails | Listing activity card is omitted; the report still renders |
| Unknown `range` value | Falls back to 7 days |

## Tests

`unit/server/reports/model.test.ts`, `review-analytics-model.test.ts`,
`unit/server/reputation/review-snapshot.test.ts`,
`integration/db/reports-load.test.ts`, `integration/db/review-history.test.ts`
(need a `*_test` database), smoke guest redirect for `/tools/reports`.

## Planned / known gaps

- **Email digest not built.** Needs an outbound mail provider (credentials and
  a sender domain) and a per-owner opt-in; both are product decisions. A weekly
  digest job can reuse `loadActivityReport` unchanged.
- No review topics / sentiment themes yet (needs an LLM or keyword model; not
  built, so not shown).
- No competitor benchmark.
- No export (PDF/CSV).
