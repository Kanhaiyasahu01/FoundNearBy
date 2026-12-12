import { SubmitButton } from "@/components/ui/submit-button";
import { primaryButtonClass } from "@/components/forms/field";
import { RankMap } from "@/components/local-intel/rank-map";
import { RankStat, percent } from "@/components/local-intel/rank-stat";
import { ScanPoller } from "@/components/local-intel/scan-poller";
import { cn } from "@/lib/utils";
import { SCAN_JOB, averageRankBand, clickShareImprovement, clickShareOf, isTerminalStatus } from "@/server/local-intel";
import { startMapsScanAction } from "@/server/local-intel-app/actions";
import type { MapsRankingData } from "@/server/local-intel-app/load";
import {
  buildGridCells,
  formatImprovement,
  googleMapsPlaceUrl,
  parsePointParam,
  shortRankMove,
  sightingsAtPoint,
  summarizeRunPoints,
} from "@/server/local-intel-app/view-model";

type Ready = Extract<MapsRankingData, { state: "ready" }>;

const REASONS: Record<string, string> = {
  account_problem: "The data provider account needs attention, so this scan stopped. Nothing more was bought.",
  gave_up_waiting: "The provider took too long, so the scan was closed with what had arrived.",
  not_available: "This scan could not be sent.",
};

/**
 * One keyword's scan: the keyword tabs, the scan button with its cost shown first, the run's honest status, the map, the
 * headline numbers and the tap-a-point drill-down. A scan in progress shows a poller that refreshes the page until it ends.
 */
export function ScanPanel({ data, pointParam }: { data: Ready; pointParam: string | undefined }) {
  const { subject, run, points, keyword } = data;
  if (subject === null || keyword === null) return null;

  const active = run !== null && !isTerminalStatus(run.status);
  const cells = run === null ? [] : buildGridCells(points, run.gridSize);
  const summary = summarizeRunPoints(points);
  const share = clickShareOf(points);
  const improvement = data.beforeAfter?.comparison.comparable
    ? formatImprovement(clickShareImprovement(clickShareOf(data.beforeAfter.baselinePoints), share))
    : null;
  const selected = run === null ? null : parsePointParam(pointParam, run.gridSize);
  const sightings = selected === null ? [] : sightingsAtPoint(points, selected.row, selected.col);
  const selectedPoint = selected === null ? undefined : points.find((p) => p.row === selected.row && p.col === selected.col);

  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      {subject.keywords.length > 1 ? (
        <nav aria-label="Keywords" className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
          {subject.keywords.map((k) => (
            <a
              key={k}
              href={`/tools/maps?keyword=${encodeURIComponent(k)}`}
              aria-current={k === keyword ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition active:scale-95",
                k === keyword ? "border-transparent bg-brand text-lime" : "border-line bg-card text-ink",
              )}
            >
              {k}
            </a>
          ))}
        </nav>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-ink">&ldquo;{keyword}&rdquo;</h2>
          <p className="text-xs text-brand-muted">
            {run === null
              ? data.manualControls
                ? "No scan yet for this keyword."
                : "Your AI agent will scan this automatically."
              : active
                ? "Scan in progress. This page updates by itself."
                : `Scanned ${run.finishedAt?.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) ?? ""}${data.manualControls ? "" : ". Your AI agent scans again every month."}`}
          </p>
        </div>
        {data.manualControls ? (
          data.scanBlock !== null ? (
            // A block means no scan can start, so there is no button to press and no tick to ask for: say why instead.
            <p role="status" className="w-full rounded-2xl border border-amber-300 px-3 py-2 text-xs text-ink sm:w-auto sm:max-w-xs">
              Scanning is off here: {data.scanBlock}
            </p>
          ) : (
            <form action={startMapsScanAction} className="w-full sm:w-auto">
              <input type="hidden" name="keyword" value={keyword} />
              {data.testMode ? (
                <label className="mb-2 flex cursor-pointer items-start gap-2 rounded-2xl border border-amber-300 px-3 py-2 text-xs text-ink">
                  <input type="checkbox" name="confirmSpend" value="yes" required className="mt-0.5 size-4 shrink-0 accent-ink" />
                  <span>
                    I understand this spends real credit, <strong>{data.costText}</strong>.
                  </span>
                </label>
              ) : null}
              <SubmitButton pendingLabel="Starting…" className={primaryButtonClass}>
                {run === null ? "Scan now" : "Scan again"}
              </SubmitButton>
              {data.costText ? <p className="mt-1.5 text-center text-xs text-brand-muted sm:text-right">Cost: {data.costText}</p> : null}
            </form>
          )
        ) : null}
      </div>

      {active ? (
        <>
          <ScanPoller intervalMs={SCAN_JOB.firstPollMs} />
          <p role="status" className="mt-4 rounded-2xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
            Checking for results… {summary.scored} of {summary.total} points done.
          </p>
        </>
      ) : null}

      {run !== null && run.status === "FAILED" ? (
        <p role="alert" className="mt-4 rounded-2xl border border-line px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {run.error ? (REASONS[run.error] ?? "The scan did not finish.") : "The scan did not finish."} You can try again.
        </p>
      ) : null}
      {run !== null && run.status === "PARTIAL" ? (
        <p role="status" className="mt-4 rounded-2xl border border-line px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          Partial result: {summary.scored} of {summary.total} points came back. The numbers below cover only those.
        </p>
      ) : null}

      {run !== null && cells.length > 0 ? (
        <div className="mt-4">
          <RankMap cells={cells} keyword={keyword} base={data.map} areaName={data.areaName} businessName={data.businessName} selected={selected} />
          {summary.scored > 0 ? (
            <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <RankStat
                label="Average position"
                value={summary.averageRank === null ? "–" : String(summary.averageRank)}
                band={averageRankBand(summary.averageRank)}
                note={data.beforeAfter?.comparison.comparable ? shortRankMove(data.beforeAfter.comparison.averageRankChange, "your first scan") : null}
              />
              <RankStat label="Top 3 placements" value={percent(summary.topShare)} />
              <RankStat label="Found at all" value={percent(summary.foundShare)} />
              <RankStat label="Share of local voice" value={share.shareOfVoice === null ? "–" : `${share.shareOfVoice}%`} />
              {improvement !== null ? (
                <RankStat
                  label="Improvement"
                  value={improvement}
                  note={improvement.startsWith("+") ? "↑ click share since your first scan" : improvement.startsWith("-") ? "↓ click share since your first scan" : "→ click share since your first scan"}
                />
              ) : null}
            </dl>
          ) : null}
          {summary.scored > 0 && summary.foundShare === 0 ? (
            <p className="mt-3 rounded-2xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
              Your business was not found in the top 20 at any point. A point where you are not found counts as position 21 in the average.
            </p>
          ) : null}
        </div>
      ) : null}

      {selected !== null && selectedPoint ? (
        <div id="point" className="mt-4 scroll-mt-20 rounded-2xl border border-line px-4 py-3">
          <p className="text-sm font-semibold text-ink">
            Row {selected.row + 1}, column {selected.col + 1}
          </p>
          <p className="text-xs text-brand-muted">
            {selectedPoint.state !== "ok"
              ? "No result for this point."
              : selectedPoint.rank === null
                ? "Your business was not found in the top 20 here. Others seen:"
                : `Your business ranks ${selectedPoint.rank} here. Others seen:`}
          </p>
          {selectedPoint.state === "ok" ? (
            <ol className="mt-2 flex flex-col gap-1 text-sm text-ink">
              {sightings.slice(0, 10).map((s) => (
                <li key={s.placeId} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {s.rank}.{" "}
                    <a href={googleMapsPlaceUrl(s.placeId)} target="_blank" rel="noopener noreferrer" className="underline">
                      {s.title ?? `Competitor …${s.placeId.slice(-6)}`}
                    </a>
                  </span>
                  <span className="shrink-0 text-xs text-brand-muted">{s.rating !== null ? `${s.rating}★` : ""}</span>
                </li>
              ))}
              {sightings.length === 0 ? <li className="text-xs text-brand-muted">No other businesses were seen here.</li> : null}
            </ol>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
