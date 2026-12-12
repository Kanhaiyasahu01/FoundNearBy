import { ChartNoAxesCombinedIcon } from "lucide-react";
import {
  InsightCard,
  InsightCardSkeleton,
} from "@/components/dashboard/insight-card";
import { loadPerformanceInsights } from "@/server/gbp-insights/access";

/** Same footprint as the loaded card so Suspense does not shift the home layout. */
export function PerformanceCardSkeleton() {
  return <InsightCardSkeleton />;
}

/**
 * Home leaf for GBP Performance totals. Own Suspense boundary so a slow
 * Insights call cannot delay the profile shell. Soft-fails with honest copy
 * when Google Performance is down — never throws into the route boundary.
 */
export async function PerformanceCard({ businessId, days = 28 }: { businessId: string; days?: number }) {
  const insights = await loadPerformanceInsights(businessId, days);
  // Keep the insight-card footprint even when empty so Suspense → load does
  // not collapse the rail slot (layout jump on phones).
  if (insights.status !== "ok") {
    return (
      <InsightCard
        icon={ChartNoAxesCombinedIcon}
        title="Business activity"
        caption={
          insights.status === "failed"
            ? "Temporarily unavailable"
            : "When Google is linked"
        }
      >
        <p className="text-sm text-brand-muted">{insights.message}</p>
      </InsightCard>
    );
  }

  const highlight = insights.metrics.filter((m) =>
    ["CALL_CLICKS", "WEBSITE_CLICKS", "BUSINESS_DIRECTION_REQUESTS"].includes(
      m.metric
    )
  );
  const impressions = insights.metrics
    .filter((m) => m.metric.includes("IMPRESSIONS"))
    .reduce((sum, m) => sum + m.total, 0);

  return (
    <InsightCard
      icon={ChartNoAxesCombinedIcon}
      title="Business activity"
      caption={
        insights.isTestData
          ? `${insights.rangeLabel} · ${insights.providerLabel} (not real Google)`
          : `${insights.rangeLabel} · ${insights.providerLabel}`
      }
    >
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-paper-deep/60 px-2.5 py-2">
          <dt className="truncate text-[11px] font-medium text-brand-muted">
            Impressions
          </dt>
          <dd className="text-base font-semibold tabular-nums text-ink">
            {impressions.toLocaleString("en-IN")}
          </dd>
        </div>
        {highlight.slice(0, 3).map((row) => (
          <div
            key={row.metric}
            className="rounded-xl bg-paper-deep/60 px-2.5 py-2"
          >
            <dt className="truncate text-[11px] font-medium text-brand-muted">
              {row.label}
            </dt>
            <dd className="text-base font-semibold tabular-nums text-ink">
              {row.total.toLocaleString("en-IN")}
            </dd>
          </div>
        ))}
      </dl>
    </InsightCard>
  );
}
