import { RankMap } from "@/components/local-intel/rank-map";
import type { MapBase } from "@/server/local-intel-app/map-config";
import type { BeforeAfter } from "@/server/local-intel-app/load";
import { buildGridCells, describeRankChange, explainNotComparable } from "@/server/local-intel-app/view-model";
import type { PointRecord, RunRecord } from "@/server/local-intel";

const when = (d: Date | null) => d?.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) ?? "";

/**
 * Before and after, the way a leading competitor shows it: the first scan of this keyword beside the latest, with one sentence saying
 * what changed. When the two scans measure different things the card says so instead of showing a made-up difference.
 */
export function BeforeAfterCard({
  data,
  latest,
  latestPoints,
  base,
  areaName = null,
  businessName = null,
  keyword = "",
}: {
  data: BeforeAfter;
  latest: RunRecord;
  latestPoints: readonly PointRecord[];
  /** What sits behind the pins of both maps, which are drawn side by side as a leading competitor does. */
  base: MapBase;
  areaName?: string | null;
  businessName?: string | null;
  keyword?: string;
}) {
  const { baseline, baselinePoints, comparison } = data;
  const comparable = comparison.comparable;
  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <h2 className="text-sm font-semibold text-ink">Before and after</h2>
      <p className="mt-0.5 text-xs text-brand-muted">The first scan of this keyword next to the latest.</p>
      {comparable ? (
        <p className="mt-3 text-sm font-semibold text-ink">{describeRankChange(comparison.averageRankChange, "the first scan")}</p>
      ) : (
        <p className="mt-3 rounded-2xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">{explainNotComparable(comparison.reason)}</p>
      )}
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <figure>
          <RankMap cells={buildGridCells(baselinePoints, baseline.gridSize)} keyword={keyword} base={data.baselineMap} areaName={areaName} businessName={businessName} interactive={false} showKey={false} />
          <figcaption className="mt-1.5 text-xs text-brand-muted">First scan, {when(baseline.finishedAt)}</figcaption>
        </figure>
        <figure>
          <RankMap cells={buildGridCells(latestPoints, latest.gridSize)} keyword={keyword} base={base} areaName={areaName} businessName={businessName} interactive={false} showKey={false} />
          <figcaption className="mt-1.5 text-xs text-brand-muted">Latest, {when(latest.finishedAt)}</figcaption>
        </figure>
      </div>
    </section>
  );
}
