import type { DataSource } from "../ports/domain";
import type { RunSummary } from "./rank-metrics";

/**
 * Before and after, the way a leading competitor shows it: the first scan of a keyword next to the latest, so the owner can see the work
 * paid off. Two scans are only compared when they measure the same thing; otherwise the answer says why not, and no number is
 * produced (a different grid or area would make any difference meaningless).
 */

/** What makes two scans measure the same thing. */
export type RunSignature = {
  readonly gridSize: number;
  readonly radiusM: number;
  readonly centerLat: number;
  readonly centerLng: number;
  readonly methodologyVersion: number;
  readonly dataSource: DataSource;
};

/** A scan as the comparison needs it. */
export type ComparableRun = { readonly signature: RunSignature; readonly summary: RunSummary };

/** Why two scans cannot be compared. */
export type NotComparableReason = "different_data_source" | "different_method" | "different_settings" | "not_scored";

/** The comparison, or the reason there is none. */
export type RunComparison =
  | {
      readonly comparable: true;
      /** Latest average rank minus the baseline's. Negative means the business moved up. Null if either has no average. */
      readonly averageRankChange: number | null;
      /** Change in the share of points in the top band, as a fraction (0.1 is ten points). */
      readonly topShareChange: number | null;
      readonly foundShareChange: number | null;
    }
  | { readonly comparable: false; readonly reason: NotComparableReason };

const round2 = (n: number) => Math.round(n * 100) / 100;
const delta = (latest: number | null, baseline: number | null): number | null =>
  latest === null || baseline === null ? null : round2(latest - baseline);

/** Coordinates are stored as floats, so "the same centre" means the same to about a metre (five decimal places). */
const sameCentre = (a: number, b: number) => Math.abs(a - b) < 0.00001;

/**
 * Compares a baseline scan with the latest. Sandbox and live scans are never compared (rule 17), nor scans made with a
 * different formula version, grid size, radius or centre, nor a scan with nothing scored. Complete runs only should be passed:
 * a partial run compares only the points it has, which the screen says.
 */
export function compareRuns(baseline: ComparableRun, latest: ComparableRun): RunComparison {
  const a = baseline.signature;
  const b = latest.signature;
  if (a.dataSource !== b.dataSource) return { comparable: false, reason: "different_data_source" };
  if (a.methodologyVersion !== b.methodologyVersion) return { comparable: false, reason: "different_method" };
  if (a.gridSize !== b.gridSize || a.radiusM !== b.radiusM || !sameCentre(a.centerLat, b.centerLat) || !sameCentre(a.centerLng, b.centerLng)) {
    return { comparable: false, reason: "different_settings" };
  }
  if (baseline.summary.scored === 0 || latest.summary.scored === 0) return { comparable: false, reason: "not_scored" };
  return {
    comparable: true,
    averageRankChange: delta(latest.summary.averageRank, baseline.summary.averageRank),
    topShareChange: delta(latest.summary.topShare, baseline.summary.topShare),
    foundShareChange: delta(latest.summary.foundShare, baseline.summary.foundShare),
  };
}
