import { MAPS_SCAN, RANK_BANDS } from "../config/scan-settings";
import type { PointOutcome } from "../ports/domain";

/*
 * Rank metrics, ported from the MIT-licensed OpenGMB project (packages/core/src/geogrid/analytics.ts,
 * Copyright (c) 2026 Synectus Private Limited), then changed: points that are pending, failed or unavailable in the
 * market are excluded from the averages and reported as missing, instead of being counted as "not found".
 */

/** The part of a point outcome the metrics need. */
export type RankedPoint = Pick<PointOutcome, "state" | "rank">;

/** Which colour band a point belongs in. Presentation only; the thresholds are in `RANK_BANDS`. */
export type RankBand = "top" | "good" | "deep" | "not_found" | "pending" | "failed" | "unavailable";

/** The headline numbers for one keyword's grid. */
export type RunSummary = {
  /** Points in the grid. */
  readonly total: number;
  /** Points with a usable answer. Only these count in the numbers below. */
  readonly scored: number;
  readonly pending: number;
  readonly failed: number;
  readonly unavailable: number;
  /** True when every point was scored. A partial run is shown as partial (rule 28). */
  readonly complete: boolean;
  /** Mean rank over scored points, a point not found counting as `notFoundRank`. Null with nothing scored. */
  readonly averageRank: number | null;
  /** Share of scored points where the subject ranks in the top band (0 to 1). */
  readonly topShare: number | null;
  /** Share of scored points where the subject appears at all (0 to 1). */
  readonly foundShare: number | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Splits points into the scored ones and a count of those missing, by reason. */
function partition(points: readonly RankedPoint[]) {
  const scored = points.filter((p) => p.state === "ok");
  return {
    scored,
    pending: points.filter((p) => p.state === "pending").length,
    failed: points.filter((p) => p.state === "failed").length,
    unavailable: points.filter((p) => p.state === "unavailable").length,
  };
}

/**
 * Average rank over the scored points. A point where the subject was not found counts as `notFoundRank` (one worse
 * than the deepest result fetched), so a grid that is mostly "not found" scores worse than one found at the edge.
 */
export function averageRank(points: readonly RankedPoint[], notFoundRank: number = MAPS_SCAN.notFoundRank): number | null {
  const { scored } = partition(points);
  if (scored.length === 0) return null;
  const sum = scored.reduce((total, p) => total + (p.rank ?? notFoundRank), 0);
  return round2(sum / scored.length);
}

/** Share of scored points where the subject ranks at or above the top cutoff. */
export function topShare(points: readonly RankedPoint[], cutoff: number = RANK_BANDS.top): number | null {
  const { scored } = partition(points);
  if (scored.length === 0) return null;
  return round2(scored.filter((p) => p.rank !== null && p.rank <= cutoff).length / scored.length);
}

/** Share of scored points where the subject was found at all. */
export function foundShare(points: readonly RankedPoint[]): number | null {
  const { scored } = partition(points);
  if (scored.length === 0) return null;
  return round2(scored.filter((p) => p.rank !== null).length / scored.length);
}

/** All the headline numbers for one grid at once. */
export function summarizePoints(points: readonly RankedPoint[]): RunSummary {
  const { scored, pending, failed, unavailable } = partition(points);
  return {
    total: points.length,
    scored: scored.length,
    pending,
    failed,
    unavailable,
    complete: points.length > 0 && scored.length === points.length,
    averageRank: averageRank(points),
    topShare: topShare(points),
    foundShare: foundShare(points),
  };
}

/**
 * The band for an average position, with the same thresholds as a single point, so a map and its headline number agree: green
 * up to 3, amber up to 10, red up to the scan depth, black beyond it (a business missing from most of the map averages above
 * the depth because a not-found point counts as one past it). Null when there is no average.
 */
export function averageRankBand(average: number | null): Extract<RankBand, "top" | "good" | "deep" | "not_found"> | null {
  if (average === null) return null;
  if (average <= RANK_BANDS.top) return "top";
  if (average <= RANK_BANDS.good) return "good";
  if (average <= MAPS_SCAN.depth) return "deep";
  return "not_found";
}

/** The band for one point. "Not found" and "unavailable in this market" stay different answers (rule 42). */
export function rankBand(point: RankedPoint): RankBand {
  if (point.state !== "ok") return point.state;
  if (point.rank === null) return "not_found";
  if (point.rank <= RANK_BANDS.top) return "top";
  if (point.rank <= RANK_BANDS.good) return "good";
  return "deep";
}
