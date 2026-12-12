import Link from "next/link";
import { RankLegend } from "@/components/local-intel/rank-legend";
import { RankMap } from "@/components/local-intel/rank-map";
import { RankStat, percent } from "@/components/local-intel/rank-stat";
import { cn } from "@/lib/utils";
import { averageRankBand, clickShareImprovement, clickShareOf, formatDistance } from "@/server/local-intel";
import type { MapsReportData, ReportKeyword } from "@/server/local-intel-app/report";
import {
  buildGridCells,
  describeRankChange,
  explainNotComparable,
  formatImprovement,
  shortRankMove,
  summarizeRunPoints,
} from "@/server/local-intel-app/view-model";
import type { UpdateInput } from "@/server/updates/model";
import { nothingDone, previousMonthName, reportTiles, workRows, type ReportChange } from "@/server/updates/report-model";
import type { UpdateWindow } from "@/server/updates/windows";

const when = (date: Date | null) => date?.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) ?? "";

const TONE_CLASS: Record<ReportChange["tone"], string> = {
  up: "text-emerald-700 dark:text-emerald-400",
  down: "text-red-700 dark:text-red-300",
  flat: "text-brand-muted",
};
/** An arrow beside the words, so the direction is never carried by colour alone. */
const TONE_MARK: Record<ReportChange["tone"], string> = { up: "↑", down: "↓", flat: "→" };

/** The headline numbers: calls, direction requests and website clicks, each against the month before. */
function ActivityTiles({ input, window }: { input: UpdateInput; window: UpdateWindow }) {
  const tiles = reportTiles(input.performance, previousMonthName(window));
  if (tiles === null) {
    return (
      <p className="mt-4 rounded-2xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
        {input.listingVerified
          ? "Google has not shared last month's calls, directions and website clicks yet. They usually arrive a few days late."
          : "Google shares calls, directions and website clicks only for a verified profile. Verify your profile to see them here."}
      </p>
    );
  }
  return (
    <dl className="mt-4 grid grid-cols-3 gap-2">
      {tiles.map((tile) => (
        <div key={tile.id} className="min-w-0 rounded-2xl bg-paper-deep px-3 py-3">
          <dt className="text-xs text-brand-muted">{tile.label}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums text-ink">{tile.value}</dd>
          {tile.change ? (
            <dd className={cn("mt-0.5 text-xs font-semibold", TONE_CLASS[tile.change.tone])}>
              <span aria-hidden>{TONE_MARK[tile.change.tone]} </span>
              {tile.change.text}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** One scan's headline numbers in a line under its map, so the first and the latest can be read side by side. */
function ScanLine({ label, run, points }: { label: string; run: ReportKeyword["latest"]; points: ReportKeyword["latestPoints"] }) {
  const summary = summarizeRunPoints(points);
  return (
    <figcaption className="mt-1.5 text-xs text-brand-muted">
      <span className="font-semibold text-ink">
        {label}, {when(run.finishedAt ?? run.createdAt)}
      </span>
      {summary.scored > 0 ? ` · Average position ${summary.averageRank ?? "–"} · Top 3: ${percent(summary.topShare)}` : ""}
    </figcaption>
  );
}

/**
 * One keyword, laid out the way a leading competitor's report is: the keyword and the area covered, the first scan and the latest side by side
 * with their own numbers, how much the business improved since it started, and the latest headline numbers.
 */
function KeywordMaps({ item, data, businessName }: { item: ReportKeyword; data: Extract<MapsReportData, { state: "ready" }>; businessName: string }) {
  const summary = summarizeRunPoints(item.latestPoints);
  const latestShare = clickShareOf(item.latestPoints);
  const improvement =
    item.comparison?.comparable === true ? formatImprovement(clickShareImprovement(clickShareOf(item.baselinePoints), latestShare)) : null;
  const mapProps = { keyword: item.keyword, areaName: data.areaName, businessName, interactive: false, showKey: false } as const;
  const grid = item.latest.gridSize;
  return (
    <section aria-label={`Maps ranking for ${item.keyword}`} className="mt-5 first:mt-4">
      <h3 className="text-sm font-semibold text-ink">
        Keyword: <span className="text-accent-ink">{item.keyword}</span>
      </h3>
      <p className="mt-0.5 text-xs text-brand-muted">
        Area: about {formatDistance(item.latest.radiusM, data.distanceUnit)} around your business, {grid} × {grid} points
      </p>
      {item.comparison === null ? (
        <p className="mt-1 text-xs text-brand-muted">This is your first scan. Next month this shows how your ranking has changed since you started.</p>
      ) : item.comparison.comparable ? (
        <p className="mt-1 text-sm font-semibold text-ink">{describeRankChange(item.comparison.averageRankChange, "your first scan")}</p>
      ) : (
        <p className="mt-1 rounded-2xl bg-paper-deep px-3 py-2 text-xs text-brand-muted">{explainNotComparable(item.comparison.reason, "the first scan")}</p>
      )}
      <div className={cn("mt-3 grid grid-cols-1 gap-4", item.baseline !== null && "sm:grid-cols-2")}>
        {item.baseline !== null && item.baselineMap !== null ? (
          <figure>
            <RankMap cells={buildGridCells(item.baselinePoints, item.baseline.gridSize)} base={item.baselineMap} {...mapProps} />
            <ScanLine label="First scan" run={item.baseline} points={item.baselinePoints} />
          </figure>
        ) : null}
        <figure>
          <RankMap cells={buildGridCells(item.latestPoints, grid)} base={item.latestMap} {...mapProps} />
          <ScanLine label="Latest scan" run={item.latest} points={item.latestPoints} />
        </figure>
      </div>
      {summary.scored > 0 ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <RankStat
            label="Average position"
            value={summary.averageRank === null ? "–" : String(summary.averageRank)}
            band={averageRankBand(summary.averageRank)}
            note={item.comparison?.comparable ? shortRankMove(item.comparison.averageRankChange, "your first scan") : null}
          />
          <RankStat label="Top 3 placements" value={percent(summary.topShare)} />
          <RankStat label="Share of local voice" value={latestShare.shareOfVoice === null ? "–" : `${latestShare.shareOfVoice}%`} />
          {improvement !== null ? (
            <RankStat
              label="Improvement"
              value={improvement}
              note={improvement.startsWith("+") ? "↑ click share since your first scan" : improvement.startsWith("-") ? "↓ click share since your first scan" : "→ click share since your first scan"}
            />
          ) : null}
        </dl>
      ) : null}
    </section>
  );
}

/** The maps part of the report, or a plain sentence saying what is missing and where to fix it. */
function MapsSection({ maps, businessName, note }: { maps: MapsReportData; businessName: string; note: string | null }) {
  if (maps.state === "off") return null;
  return (
    <section aria-labelledby="report-maps" className="mt-5 rounded-3xl border border-line bg-card p-5">
      <h2 id="report-maps" className="text-base font-semibold text-ink">
        Where you show up on Google Maps
      </h2>
      {maps.state === "ready" && note ? <p className="mt-0.5 text-xs text-brand-muted">{note}</p> : null}
      {maps.state === "not_set_up" ? (
        <p className="mt-2 text-sm text-brand-muted">
          Your Maps ranking is not set up yet. <Link href="/tools/maps" className="font-semibold underline">Set it up</Link> and your first scan will appear here.
        </p>
      ) : maps.state === "no_scans" ? (
        <p className="mt-2 text-sm text-brand-muted">No scan had finished by then. Once one finishes, it appears here.</p>
      ) : (
        <>
          {maps.dataSource === "sandbox" ? (
            <p role="note" className="mt-2 rounded-2xl border border-amber-300 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:text-amber-200">
              Sample data: the provider&apos;s free test mode, not your real ranking.
            </p>
          ) : null}
          {maps.keywords.map((item) => (
            <KeywordMaps key={item.keyword} item={item} data={maps} businessName={businessName} />
          ))}
          <RankLegend />
          {maps.moreKeywords > 0 ? (
            <p className="mt-3 text-xs text-brand-muted">
              {maps.moreKeywords} more {maps.moreKeywords === 1 ? "keyword is" : "keywords are"} on the{" "}
              <Link href="/tools/maps" className="font-semibold underline">Maps ranking</Link> screen.
            </p>
          ) : null}
          <p className="mt-3">
            <Link href="/tools/maps" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
              See every point and who beats you
            </Link>
          </p>
        </>
      )}
    </section>
  );
}

/** Work FoundNearBy sent to Google in the month. Counts are real; with none, one sentence says so. */
function WorkCompleted({ input }: { input: UpdateInput }) {
  const rows = workRows(input.done);
  return (
    <section aria-labelledby="report-work" className="mt-5 rounded-3xl border border-line bg-card p-5">
      <h2 id="report-work" className="text-base font-semibold text-ink">
        Work completed this month
      </h2>
      {nothingDone(input.done) ? (
        <p className="mt-2 text-sm text-brand-muted">
          {input.listingVerified
            ? "Nothing was sent to Google this month. When you approve drafts, they are counted here once they are sent."
            : "Nothing was sent to Google, because your profile is not verified yet."}
        </p>
      ) : (
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {rows.map((row) => (
            <div key={row.id} className="min-w-0 rounded-2xl bg-paper-deep px-3 py-3">
              <dd className="text-2xl font-semibold tabular-nums text-ink">{row.count}</dd>
              <dt className="mt-0.5 text-xs text-brand-muted">{row.label}</dt>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/**
 * The monthly report, drawn in the app the way a leading competitor's report reads: the month at the top, how customers found you against
 * the month before, your Maps ranking before and after, and the work done. Every block says what is missing instead of showing a
 * zero. It is made from the same data as the emailed report, plus the heat maps, which an email cannot hold.
 */
export function MonthlyReport({
  input,
  window,
  maps,
  mapsNote = null,
}: {
  input: UpdateInput;
  window: UpdateWindow;
  maps: MapsReportData;
  /** Says which scans the maps show: the latest, or those as they stood at the end of a past month. */
  mapsNote?: string | null;
}) {
  return (
    <article aria-label={`Monthly report, ${window.label}`}>
      <section className="rounded-3xl border border-line bg-card p-5">
        <p className="text-xs font-semibold tracking-wide text-brand-muted uppercase">{input.businessName}</p>
        <h2 className="mt-1 text-xl font-semibold text-ink sm:text-2xl">Monthly report · {window.label}</h2>
        <p className="mt-1 text-sm text-brand-muted">Here&apos;s how your business performed online this month.</p>
        <ActivityTiles input={input} window={window} />
      </section>
      <MapsSection maps={maps} businessName={input.businessName} note={mapsNote} />
      <WorkCompleted input={input} />
    </article>
  );
}
