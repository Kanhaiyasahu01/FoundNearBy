import { MOMENTUM } from "../config/scan-settings";
import type { DataSource } from "../ports/domain";
import type { CompetitorRow } from "./competitors";

/*
 * Snapshot diffs, adapted from the MIT-licensed OpenGMB project (packages/core/src/geogrid/competitor-snapshots.ts,
 * Copyright (c) 2026 Synectus Private Limited). Changes: the first snapshot is "baseline" rather than silently
 * "continuing", snapshots from different data sources are never compared, rows hold numbers only (names are not
 * needed to diff, and may not be stored yet), and unknown stays null and is never turned into zero.
 */

const MS_PER_DAY = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The numbers kept for one competitor in one keyword's snapshot. */
export type CompetitorSnapshotRow = Pick<
  CompetitorRow,
  "placeId" | "appearances" | "averageRank" | "bestRank" | "beatsSubjectAt" | "rating" | "reviewCount"
>;

/** All competitors seen in one keyword's run, stamped with when and from which data source. */
export type CompetitorSnapshot = {
  readonly dataSource: DataSource;
  readonly capturedAt: Date;
  readonly rows: readonly CompetitorSnapshotRow[];
};

/** Reduces a competitor table to the numbers a snapshot keeps. */
export function toSnapshotRows(table: readonly CompetitorRow[]): CompetitorSnapshotRow[] {
  return table.map((r) => ({
    placeId: r.placeId,
    appearances: r.appearances,
    averageRank: r.averageRank,
    bestRank: r.bestRank,
    beatsSubjectAt: r.beatsSubjectAt,
    rating: r.rating,
    reviewCount: r.reviewCount,
  }));
}

/** How a competitor's row moved between two snapshots. */
export type CompetitorChange = {
  readonly placeId: string;
  /** `baseline`: there is nothing to compare with yet. `new` and `dropped` need a previous snapshot. */
  readonly status: "baseline" | "new" | "dropped" | "continuing";
  readonly current: CompetitorSnapshotRow | null;
  readonly previous: CompetitorSnapshotRow | null;
  /** Previous average rank minus the current one: positive means it moved up. Null unless continuing. */
  readonly rankChange: number | null;
  /** Change in how many points it beats the subject at. Null unless continuing. */
  readonly beatsSubjectChange: number | null;
  /** Reviews gained since the previous snapshot. Null when either count is unknown. Never zero by default. */
  readonly reviewsAdded: number | null;
  /** Rating change. Null when either rating is unknown. */
  readonly ratingChange: number | null;
};

/** The result of comparing two snapshots, with the reason when they cannot be compared. */
export type SnapshotDiff = {
  readonly comparable: boolean;
  readonly reason: "no_previous" | "different_data_source" | null;
  readonly changes: readonly CompetitorChange[];
};

const delta = (current: number | null, previous: number | null, round: (n: number) => number): number | null =>
  current === null || previous === null ? null : round(current - previous);

const byThreat = (a: CompetitorSnapshotRow, b: CompetitorSnapshotRow) =>
  b.beatsSubjectAt - a.beatsSubjectAt ||
  b.appearances - a.appearances ||
  a.averageRank - b.averageRank ||
  a.placeId.localeCompare(b.placeId);

/**
 * Compares a snapshot with the previous one for the same keyword. With no previous snapshot, or one from another
 * data source, nothing is called new or dropped: every row is `baseline` and the reason says why (a first scan must
 * not look like a field of brand-new competitors). Output order: current rows by threat, then dropped rows.
 */
export function diffCompetitorSnapshots(current: CompetitorSnapshot, previous: CompetitorSnapshot | null): SnapshotDiff {
  const comparable = previous !== null && previous.dataSource === current.dataSource;
  if (!comparable) {
    return {
      comparable: false,
      reason: previous === null ? "no_previous" : "different_data_source",
      changes: [...current.rows].sort(byThreat).map((row) => ({
        placeId: row.placeId,
        status: "baseline" as const,
        current: row,
        previous: null,
        rankChange: null,
        beatsSubjectChange: null,
        reviewsAdded: null,
        ratingChange: null,
      })),
    };
  }

  const before = new Map(previous.rows.map((r) => [r.placeId, r]));
  const seen = new Set<string>();
  const live = [...current.rows].sort(byThreat).map((row): CompetitorChange => {
    seen.add(row.placeId);
    const prior = before.get(row.placeId);
    if (prior === undefined) {
      return { placeId: row.placeId, status: "new", current: row, previous: null, rankChange: null, beatsSubjectChange: null, reviewsAdded: null, ratingChange: null };
    }
    return {
      placeId: row.placeId,
      status: "continuing",
      current: row,
      previous: prior,
      rankChange: round2(prior.averageRank - row.averageRank),
      beatsSubjectChange: row.beatsSubjectAt - prior.beatsSubjectAt,
      reviewsAdded: delta(row.reviewCount, prior.reviewCount, Math.round),
      ratingChange: delta(row.rating, prior.rating, round1),
    };
  });
  const dropped: CompetitorChange[] = [...previous.rows]
    .filter((r) => !seen.has(r.placeId))
    .sort(byThreat)
    .map((row) => ({
      placeId: row.placeId,
      status: "dropped" as const,
      current: null,
      previous: row,
      rankChange: null,
      beatsSubjectChange: null,
      reviewsAdded: null,
      ratingChange: null,
    }));
  return { comparable: true, reason: null, changes: [...live, ...dropped] };
}

/** A competitor's (or the subject's) public profile at one moment. Unknown values are null, never zero. */
export type ProfileSnapshot = {
  readonly placeId: string;
  readonly dataSource: DataSource;
  readonly capturedAt: Date;
  readonly reviewCount: number | null;
  readonly totalPhotos: number | null;
  readonly rating: number | null;
  readonly lastPostAt: Date | null;
};

/** How a profile has moved over about the momentum window. */
export type Momentum = {
  readonly placeId: string;
  /** `ready`: a baseline inside the window exists. The others say why there are no numbers. */
  readonly status: "ready" | "needs_second_snapshot" | "no_baseline_in_window";
  /** Days between the baseline and the current snapshot, when a baseline was used or considered. */
  readonly spanDays: number | null;
  readonly reviewsAdded: number | null;
  readonly photosAdded: number | null;
  readonly ratingChange: number | null;
  /** Reviews gained, scaled to the window length so a 27-day and a 33-day span compare fairly. */
  readonly reviewsPerWindow: number | null;
  readonly photosPerWindow: number | null;
  /** Days from the last post to the moment of the current snapshot. Null when unknown. */
  readonly daysSinceLastPost: number | null;
};

/** Options for {@link computeMomentum}. */
export type MomentumOptions = { readonly windowDays?: number; readonly toleranceDays?: number };

const ageDays = (later: Date, earlier: Date) => (later.getTime() - earlier.getTime()) / MS_PER_DAY;

/**
 * Momentum for one profile: what it gained since the snapshot closest to the window length. History from another data
 * source or another business is ignored. With no earlier snapshot it says "needs a second snapshot"; with only
 * snapshots too near or too far from the window it says so, rather than calling another span "the last 30 days".
 */
export function computeMomentum(
  current: ProfileSnapshot,
  history: readonly ProfileSnapshot[],
  options: MomentumOptions = {},
): Momentum {
  const windowDays = options.windowDays ?? MOMENTUM.windowDays;
  const toleranceDays = options.toleranceDays ?? MOMENTUM.toleranceDays;
  const daysSinceLastPost = current.lastPostAt === null ? null : Math.max(0, Math.floor(ageDays(current.capturedAt, current.lastPostAt)));
  const empty = { reviewsAdded: null, photosAdded: null, ratingChange: null, reviewsPerWindow: null, photosPerWindow: null };

  const earlier = history.filter(
    (h) => h.placeId === current.placeId && h.dataSource === current.dataSource && h.capturedAt.getTime() < current.capturedAt.getTime(),
  );
  if (earlier.length === 0) {
    return { placeId: current.placeId, status: "needs_second_snapshot", spanDays: null, ...empty, daysSinceLastPost };
  }

  const closest = earlier.reduce((best, h) =>
    Math.abs(ageDays(current.capturedAt, h.capturedAt) - windowDays) < Math.abs(ageDays(current.capturedAt, best.capturedAt) - windowDays) ? h : best,
  );
  const spanDays = round1(ageDays(current.capturedAt, closest.capturedAt));
  if (Math.abs(spanDays - windowDays) > toleranceDays) {
    return { placeId: current.placeId, status: "no_baseline_in_window", spanDays, ...empty, daysSinceLastPost };
  }

  const reviewsAdded = delta(current.reviewCount, closest.reviewCount, Math.round);
  const photosAdded = delta(current.totalPhotos, closest.totalPhotos, Math.round);
  const perWindow = (added: number | null) => (added === null ? null : round1((added * windowDays) / spanDays));
  return {
    placeId: current.placeId,
    status: "ready",
    spanDays,
    reviewsAdded,
    photosAdded,
    ratingChange: delta(current.rating, closest.rating, round1),
    reviewsPerWindow: perWindow(reviewsAdded),
    photosPerWindow: perWindow(photosAdded),
    daysSinceLastPost,
  };
}

/**
 * The place identifier gaining reviews fastest, among profiles whose momentum is ready and whose review growth is
 * known. Ties go to photo growth, then to the identifier. Null when nothing qualifies, so the screen can say "needs a
 * second scan" instead of naming a winner from missing data.
 */
export function fastestGrowing(momentums: readonly Momentum[]): string | null {
  const ranked = momentums
    .filter((m) => m.status === "ready" && m.reviewsPerWindow !== null)
    .sort(
      (a, b) =>
        (b.reviewsPerWindow ?? 0) - (a.reviewsPerWindow ?? 0) ||
        (b.photosPerWindow ?? 0) - (a.photosPerWindow ?? 0) ||
        a.placeId.localeCompare(b.placeId),
    );
  return ranked[0]?.placeId ?? null;
}
