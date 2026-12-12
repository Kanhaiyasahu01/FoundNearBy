import { ChartNoAxesCombinedIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import { Suspense } from "react";
import { PerformanceStoryBlock } from "@/components/dashboard/performance-story";
import { SearchPhrasesStrip } from "@/components/dashboard/search-phrases-strip";
import { loadPerformanceInsights } from "@/server/gbp-insights/access";
import { describeMetricChange } from "@/server/gbp-insights/change";
import { countUpdatesSentLast28Days } from "@/server/optimization/startup-insights";
import {
  actionTotals,
  buildPerformanceStory,
  channelSplit,
  REACH_MIN_SHOWN,
  shownTotals,
  type StoryCta,
} from "@/server/optimization/startup-insights-model";

/** The three numbers that mean a customer is about to act, in the order owners care about them. */
const HEADLINE = [
  { metric: "CALL_CLICKS", label: "Calls" },
  { metric: "BUSINESS_DIRECTION_REQUESTS", label: "Directions" },
  { metric: "WEBSITE_CLICKS", label: "Website clicks" },
] as const;

function Shell({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <section aria-label="How customers found you" className="min-w-0 max-w-full rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-ink">How customers found you</h2>
          <p className="text-xs text-brand-muted">{caption}</p>
        </div>
        <ChartNoAxesCombinedIcon className="size-5 shrink-0 text-brand-muted" aria-hidden />
      </div>
      {children}
    </section>
  );
}

/** Same footprint as the loaded card so Suspense does not shift Home. */
export function HomeNumbersSkeleton() {
  return <div aria-hidden className="min-h-48 animate-pulse rounded-3xl border border-line bg-paper-deep/60" />;
}

function ChangeChip({ total, previous }: { total: number; previous: number | null }) {
  const change = describeMetricChange(total, previous);
  if (!change) return null;
  const Icon = change.direction === "down" ? TrendingDownIcon : TrendingUpIcon;
  const tone =
    change.direction === "up"
      ? "text-emerald-700 dark:text-emerald-400"
      : "text-brand-muted";
  return (
    <span className={`mt-1 flex items-center gap-1 text-[11px] font-medium ${tone}`}>
      {change.direction === "same" ? null : <Icon className="size-3" aria-hidden />}
      {change.text}
    </span>
  );
}

type HomeNumbersProps = {
  businessId: string;
  /** Open fixes from the stored scan, for the "keep going" line. */
  openFixes: number;
  potentialGain: number;
  /** The most useful open fix, or null. */
  topFix: StoryCta | null;
};

/**
 * Home's real-world numbers from Google, with a plain message above them: calls, direction requests and
 * website clicks against the 28 days before, where the listing was shown (Search against Maps), and the
 * top search phrases. Too few numbers is "not enough data yet", never a row of zeros, using the same
 * threshold as the score. Own Suspense boundary so a slow Google call never delays the rest of Home; it
 * soft-fails with calm copy instead of throwing.
 */
export async function HomeNumbers({ businessId, openFixes, potentialGain, topFix }: HomeNumbersProps) {
  const insights = await loadPerformanceInsights(businessId);

  if (insights.status !== "ok") {
    return (
      <Shell caption={insights.status === "failed" ? "Temporarily unavailable" : "From Google"}>
        <p className="mt-3 text-sm text-brand-muted">{insights.message}</p>
      </Shell>
    );
  }

  const actions = actionTotals(insights.metrics);
  const shown = shownTotals(insights.metrics);
  const split = channelSplit(insights.metrics);
  const story = buildPerformanceStory({
    actions,
    shown,
    sentLast28Days: await countUpdatesSentLast28Days(businessId),
    openFixes,
    potentialGain,
    topFix,
  });
  const shownChange =
    shown.previous !== null && shown.previous >= REACH_MIN_SHOWN ? describeMetricChange(shown.current, shown.previous) : null;

  return (
    <Shell
      caption={
        insights.isTestData
          ? `${insights.rangeLabel} · ${insights.providerLabel} (not real Google)`
          : `${insights.rangeLabel} · from Google, 2 to 3 days late. Calls count taps on the call button.`
      }
    >
      <PerformanceStoryBlock story={story} />

      {!actions.hasTrend && actions.current === 0 ? (
        <p className="mt-3 rounded-2xl bg-paper-deep/60 px-4 py-3 text-sm text-brand-muted">
          Not enough data yet. Calls, directions and website clicks appear here as Google records them.
        </p>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-2">
            {HEADLINE.map(({ metric, label }) => {
              const row = insights.metrics.find((m) => m.metric === metric);
              return (
                <div key={metric} className="min-w-0 rounded-2xl bg-paper-deep/60 px-3 py-3">
                  <dt className="truncate text-[11px] font-medium text-brand-muted">{label}</dt>
                  <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-ink">
                    {(row?.total ?? 0).toLocaleString("en-IN")}
                  </dd>
                  {actions.hasTrend ? <ChangeChip total={row?.total ?? 0} previous={row?.previous ?? null} /> : null}
                </div>
              );
            })}
          </dl>
          {!actions.hasTrend ? (
            <p className="mt-2 text-xs text-brand-muted">Too few to compare with the 28 days before yet.</p>
          ) : null}
        </>
      )}

      {split ? (
        <div className="mt-3">
          <p className="text-sm text-brand-muted">
            Your business was shown{" "}
            <span className="font-semibold tabular-nums text-ink">{split.total.toLocaleString("en-IN")}</span> times on Google
            {shownChange ? ` (${shownChange.text.toLowerCase()})` : ""}.
          </p>
          <div
            role="img"
            aria-label={`Shown on Search ${split.searchPercent} percent and on Maps ${split.mapsPercent} percent`}
            className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-paper-deep"
          >
            <span className="h-full bg-brand" style={{ width: `${split.searchPercent}%` }} />
            <span className="h-full bg-lime" style={{ width: `${split.mapsPercent}%` }} />
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-brand-muted">
            <span>
              <span className="mr-1 inline-block size-2 rounded-full bg-brand align-middle" aria-hidden />
              Search {split.searchPercent}%
            </span>
            <span>
              <span className="mr-1 inline-block size-2 rounded-full bg-lime align-middle" aria-hidden />
              Maps {split.mapsPercent}%
            </span>
            <span>On phones {split.mobilePercent}%</span>
          </p>
        </div>
      ) : null}

      <Suspense fallback={null}>
        <SearchPhrasesStrip businessId={businessId} />
      </Suspense>
    </Shell>
  );
}
