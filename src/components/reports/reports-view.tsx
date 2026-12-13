import "@/components/reports/reports.css";
import { ArrowUpRightIcon, BarChart3Icon, CalendarDaysIcon, CameraIcon, FileTextIcon, MessageSquareIcon, ShieldCheckIcon, SlidersHorizontalIcon } from "lucide-react";
import { ReportOverview } from "@/components/reports/report-overview";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  PerformanceCard,
  PerformanceCardSkeleton,
} from "@/components/dashboard/performance-card";
import { ReportsNav } from "@/components/reports/reports-nav";
import {
  SearchKeywordsCard,
  SearchKeywordsCardSkeleton,
} from "@/components/reports/search-keywords-card";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { loadEnquiryReportStats } from "@/server/enquiries/store";
import { loadActivityReport } from "@/server/reports/load";
import { loadReviewAnalytics } from "@/server/reports/review-analytics";
import {
  formatReplyDuration,
  type ReviewAnalytics,
} from "@/server/reports/review-analytics-model";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import {
  isEmptyReport,
  parseReportRange,
  reportRangeDays,
  reportRangePhrase,
  reportWindow,
  REPORT_RANGES,
  REPORT_RANGE_LABEL,
  type ActivityLine,
  type ReportRange,
} from "@/server/reports/model";

type ReportsViewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

/** One kind of work with an honest breakdown of how far it got. */
function LineRow({ line }: { line: ActivityLine }) {
  const parts: { label: string; value: number; tone?: string }[] = [
    { label: "Confirmed", value: line.confirmed, tone: "text-emerald-700 dark:text-emerald-400" },
    { label: "Sent, confirming", value: line.sent },
    { label: "Queued", value: line.queued },
    { label: "Needs you", value: line.waiting, tone: "text-amber-800 dark:text-amber-300" },
    { label: "Failed", value: line.failed, tone: "text-red-700 dark:text-red-300" },
  ].filter((p) => p.value > 0);

  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const Icon = { replies: MessageSquareIcon, posts: FileTextIcon, profile: SlidersHorizontalIcon, photos: CameraIcon }[line.key];

  return (
    <li className="fnb-report-work-item rounded-2xl border border-line bg-card px-4 py-3">
      <div className="fnb-report-work-title">
        <span className="fnb-report-work-icon flex"><Icon aria-hidden className="size-5" /></span>
        <p className="text-sm font-semibold text-ink">{line.label}</p>
        <span className="fnb-report-work-count block" aria-label={`${total} tracked items`}>{total}</span>
      </div>
      {total > 0 ? (
        <div className="fnb-report-work-bar flex" aria-hidden="true">
          {parts.map((part) => <span key={part.label} data-status={part.label} style={{ width: `${part.value / total * 100}%` }} />)}
        </div>
      ) : null}
      {parts.length === 0 ? (
        <p className="mt-1 text-xs text-brand-muted">Nothing in this period.</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {parts.map((p) => (
            <li key={p.label} className="text-xs text-brand-muted">
              <span
                className={cn(
                  "text-base font-semibold tabular-nums text-ink",
                  p.tone
                )}
              >
                {p.value}
              </span>{" "}
              {p.label}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Rating, trend, star bars and reply speed from synced review history. */
function ReviewsSection({
  analytics,
  range,
}: {
  analytics: ReviewAnalytics;
  range: ReportRange;
}) {
  const max = Math.max(1, ...analytics.distribution.map((d) => d.count));
  const change = analytics.ratingChange;

  return (
    <section className="fnb-report-reviews mt-8">
      <h2 className="font-display text-lg font-semibold text-ink">Reviews</h2>
      {analytics.total === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
          No new reviews {reportRangePhrase(range)}. History fills in as reviews
          sync.
        </p>
      ) : (
        <div className="mt-3 rounded-2xl border border-line bg-card p-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-3xl font-semibold tabular-nums text-ink">
                {analytics.averageRating?.toFixed(1) ?? "–"}
                <span className="ml-1 text-base font-medium text-brand-muted">
                  / 5
                </span>
              </p>
              <p className="mt-0.5 text-xs text-brand-muted">
                {analytics.total} new review{analytics.total === 1 ? "" : "s"}
                {change !== null && change !== 0
                  ? ` · ${change > 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)} vs ${range === "today" ? "yesterday" : `previous ${range} days`}`
                  : ""}
              </p>
            </div>
            {analytics.includesTestData ? (
              <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-brand-muted">
                Test data
              </span>
            ) : null}
          </div>

          <ul className="mt-4 flex flex-col gap-1.5" aria-label="Reviews by stars">
            {analytics.distribution.map((row) => (
              <li key={row.star} className="flex items-center gap-2 text-xs">
                <span className="w-6 shrink-0 font-semibold tabular-nums text-ink">
                  {row.star}★
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-paper-deep">
                  <span
                    className="block h-full rounded-full bg-brand"
                    style={{ width: `${(row.count / max) * 100}%` }}
                  />
                </span>
                <span className="w-6 shrink-0 text-right tabular-nums text-brand-muted">
                  {row.count}
                </span>
              </li>
            ))}
          </ul>

          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-paper-deep/60 px-3 py-2.5">
              <dt className="text-[11px] font-medium text-brand-muted">
                Replied
              </dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
                {analytics.repliedPercent ?? 0}%
              </dd>
            </div>
            <div className="rounded-xl bg-paper-deep/60 px-3 py-2.5">
              <dt className="text-[11px] font-medium text-brand-muted">
                Typical reply time
              </dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">
                {analytics.medianReplyMinutes === null
                  ? "–"
                  : formatReplyDuration(analytics.medianReplyMinutes)}
              </dd>
              {analytics.replySampleSize > 0 ? (
                <p className="text-[11px] text-brand-muted">
                  from {analytics.replySampleSize} repl
                  {analytics.replySampleSize === 1 ? "y" : "ies"}
                </p>
              ) : null}
            </div>
          </dl>
        </div>
      )}
    </section>
  );
}

/**
 * Owner report: what FoundNearBy did (from our own action records, split into
 * confirmed vs sent) plus Google listing activity when the backend supports it.
 * Listing activity streams in its own Suspense leaf so a slow Google call never
 * delays the report.
 */
export async function ReportsView({ searchParams }: ReportsViewProps = {}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) {
    redirect("/onboarding");
  }

  const params = searchParams ? await searchParams : {};
  const range = parseReportRange(params.range);
  // "Today" is since midnight in the business's own time zone (India for most owners).
  const { config } = await loadPostAutopilot(workspace.business.id);
  const window = reportWindow(range, new Date(), config.timeZone);
  // Independent reads after authz: no waterfall.
  const [report, reviewAnalytics, enquiryStats] = await Promise.all([
    loadActivityReport(workspace.business.id, window.since),
    loadReviewAnalytics(workspace.business.id, window),
    loadEnquiryReportStats(workspace.business.id, window.since),
  ]);
  const phrase = reportRangePhrase(range);
  const enquiryTotal = enquiryStats.byStatus.reduce((n, r) => n + r.count, 0);
  const enquiryNew =
    enquiryStats.byStatus.find((r) => r.status === "NEW")?.count ?? 0;

  return (
    <div className="fnb-report mx-auto w-full max-w-2xl">
      <header className="fnb-report-heading flex">
        <div>
          <p className="fnb-report-heading-kicker"><BarChart3Icon aria-hidden className="size-4" /> Reports & insights</p>
          <h1>Your business report</h1>
          <p>A clear view of what happened, what&apos;s working, and what needs you.</p>
        </div>
        <Link href="/tools/updates?kind=monthly" className="fnb-report-monthly-link">
          <CalendarDaysIcon aria-hidden className="size-4" /> Monthly report <ArrowUpRightIcon aria-hidden className="size-4" />
        </Link>
      </header>
      <div className="fnb-report-toolbar">
        <ReportsNav active="activity" />

        <nav aria-label="Report period" className="fnb-report-period mt-4 flex gap-2">
          {REPORT_RANGES.map((r) => (
            <Link
              key={r}
              href={`/tools/reports?range=${r}`}
              aria-current={r === range ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition active:scale-95",
                r === range
                  ? "bg-brand text-lime"
                  : "border border-line bg-card text-ink"
              )}
            >
              {REPORT_RANGE_LABEL[r]}
            </Link>
          ))}
        </nav>

      </div>

      <ReportOverview businessName={workspace.business.name} report={report} reviews={reviewAnalytics} range={range} />

      <div className="fnb-report-details">
        <section className="fnb-report-work mt-6">
          <div className="fnb-report-panel-heading flex">
            <div><h2>Work, in detail</h2><p>Every action and where it stands.</p></div>
            <span className="fnb-report-panel-tag">{REPORT_RANGE_LABEL[range]}</span>
          </div>
          {isEmptyReport(report) ? (
            <p className="rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
              No activity {phrase} yet. Drafts, replies and posts
              show up here as soon as you approve them.
            </p>
          ) : (
            <>
              <ul className="flex flex-col gap-2">
                {report.lines.map((line) => (
                  <LineRow key={line.key} line={line} />
                ))}
              </ul>
              <p className="mt-3 text-xs text-brand-muted">
                Sent to Google: {report.ownerApproved} approved by you,{" "}
                {report.autoApproved} by autopilot under your rules.
              </p>
            </>
          )}
        </section>

        <div className="fnb-report-side">
          <ReviewsSection analytics={reviewAnalytics} range={range} />

          <section className="fnb-report-enquiries mt-8">
            <h2 className="font-display text-lg font-semibold text-ink">
              Enquiries
            </h2>
            {enquiryTotal === 0 && enquiryStats.whatsappClicks === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
                No form enquiries or WhatsApp taps {phrase}. A tap
                is not counted as a lead.
              </p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 rounded-2xl border border-line bg-card px-4 py-3 text-xs text-brand-muted">
                <li>
                  <span className="text-base font-semibold tabular-nums text-ink">
                    {enquiryTotal}
                  </span>{" "}
                  form enquir{enquiryTotal === 1 ? "y" : "ies"}
                  {enquiryNew > 0 ? ` (${enquiryNew} new)` : ""}
                </li>
                <li>
                  <span className="text-base font-semibold tabular-nums text-ink">
                    {enquiryStats.whatsappClicks}
                  </span>{" "}
                  WhatsApp tap{enquiryStats.whatsappClicks === 1 ? "" : "s"}
                </li>
              </ul>
            )}
          </section>
        </div>
      </div>

      <div className="fnb-report-discovery">
        <div className="fnb-report-google">
          {/* Google's own numbers: whole days up to yesterday. Google reports them a few days late, so "Today" has none
              and says so, instead of showing zeros that would read as "nobody found you". */}
          {reportRangeDays(range) === null ? (
            <section className="mt-8">
              <h2 className="font-display text-lg font-semibold text-ink">Customers on Google</h2>
              <p className="mt-3 rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-brand-muted">
                Google shows how many people called, asked for directions or visited your website after a delay of a
                few days, so there are no numbers for today yet. Open{" "}
                <Link href="/tools/reports?range=7" className="font-semibold text-ink underline">
                  Last 7 days
                </Link>{" "}
                to see them.
              </p>
            </section>
          ) : (
            <Suspense fallback={<PerformanceCardSkeleton />}>
              <PerformanceCard businessId={workspace.business.id} days={reportRangeDays(range) ?? 28} />
            </Suspense>
          )}

        </div>
        <div className="fnb-report-search">
          <Suspense fallback={<SearchKeywordsCardSkeleton />}>
            <SearchKeywordsCard businessId={workspace.business.id} />
          </Suspense>
        </div>
      </div>
      <p className="fnb-report-footnote flex"><ShieldCheckIcon aria-hidden className="size-4 shrink-0" /> Only work read back from Google is confirmed. Google activity can arrive a few days later; search phrases cover complete months.</p>
    </div>
  );
}
