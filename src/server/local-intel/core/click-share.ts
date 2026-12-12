import { CLICK_SHARE_BY_RANK } from "../config/scan-settings";
import type { RankedPoint } from "./rank-metrics";

/**
 * Click share: how much of the searching attention a position on the map earns, using the published points table (see
 * `CLICK_SHARE_BY_RANK`). It is how a leading competitor turns a heat map into one improvement percentage, so we can match it. Pure.
 *
 * A leading competitor adds the points of every grid point. We average over the points that have an answer instead, which gives the same
 * percentage when two scans have the same grid and stays fair when a scan is partial (a point that failed is not a zero).
 */

/** The most one point can earn: rank 1. */
export const CLICK_SHARE_MAX = CLICK_SHARE_BY_RANK[0];

/** Points for one position. A business that is not found, or ranks below the table, earns nothing. */
export function clickShareScore(rank: number | null): number {
  if (rank === null || !Number.isInteger(rank) || rank < 1) return 0;
  return CLICK_SHARE_BY_RANK[rank - 1] ?? 0;
}

/** The click share of one scan. */
export type ClickShare = {
  /** Points with an answer. A point that is waiting, failed or unavailable is left out, never counted as zero. */
  readonly scored: number;
  /** A leading competitor's number: all scored points added up. */
  readonly total: number;
  /** The average per scored point, 0 to 30. Null with nothing scored. */
  readonly mean: number | null;
  /**
   * The share of the most the grid could earn, 0 to 100: the percentage of the search "real estate" the business holds. A leading competitor names
   * a "Share of Local Voice" but does not publish its formula, so this is our definition of it.
   */
  readonly shareOfVoice: number | null;
};

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

/** The click share of a set of points. Only points with a usable answer count. */
export function clickShareOf(points: readonly RankedPoint[]): ClickShare {
  const answered = points.filter((p) => p.state === "ok");
  if (answered.length === 0) return { scored: 0, total: 0, mean: null, shareOfVoice: null };
  const total = answered.reduce((sum, p) => sum + clickShareScore(p.rank), 0);
  const mean = total / answered.length;
  return { scored: answered.length, total: round(total, 2), mean: round(mean, 3), shareOfVoice: round((mean / CLICK_SHARE_MAX) * 100, 1) };
}

/**
 * The improvement from the first scan to the latest, as a percentage of where the business started: (new - initial) / initial. Null
 * when either scan has no answers, or when the business started with no click share at all (a percentage of nothing says nothing).
 */
export function clickShareImprovement(initial: ClickShare, latest: ClickShare): number | null {
  if (initial.scored === 0 || latest.scored === 0 || initial.total === 0) return null;
  // From the exact totals, not the rounded averages, so the percentage matches the points table to the last digit.
  const start = initial.total / initial.scored;
  const end = latest.total / latest.scored;
  return round(((end - start) / start) * 100, 2);
}
