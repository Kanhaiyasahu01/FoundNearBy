import type { PointOutcome } from "../ports/domain";

/*
 * Competitor table, adapted from the MIT-licensed OpenGMB project (packages/core/src/geogrid/analytics.ts,
 * Copyright (c) 2026 Synectus Private Limited). Changes: competitors are keyed by place identifier only (a result with
 * no identifier never reaches here, see scorePoint), and the ordering is by how often a business outranks the subject,
 * which is how a leading competitor chooses its top competitors, not by how often it merely appears.
 */

/** One business seen across a keyword's grid. */
export type CompetitorRow = {
  readonly placeId: string;
  /** Points where the business appeared in the results. */
  readonly appearances: number;
  readonly averageRank: number;
  readonly bestRank: number;
  /** Points where it ranked above the subject, counting every point where the subject was not found. */
  readonly beatsSubjectAt: number;
  /** `beatsSubjectAt` as a share of the scored points (0 to 1). */
  readonly beatsSubjectShare: number;
  readonly title: string | null;
  readonly address: string | null;
  readonly rating: number | null;
  readonly reviewCount: number | null;
  readonly category: string | null;
  readonly additionalCategories: readonly string[];
};

type Accumulator = {
  ranks: number[];
  beats: number;
  title: string | null;
  address: string | null;
  rating: number | null;
  reviewCount: number | null;
  category: string | null;
  additionalCategories: readonly string[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Builds the competitor table from a keyword's scored points. Only points with a usable answer count. A business
 * "beats" the subject at a point when it ranks above it there, or when the subject is not in the results at all.
 * Details such as rating and review count are the first non-empty values seen, in point order, so the result does not
 * depend on map order. Rows come back ordered by how often they beat the subject, then appearances, then average
 * rank, then place identifier, so ties are always broken the same way.
 */
export function buildCompetitorTable(points: readonly PointOutcome[]): CompetitorRow[] {
  const scored = points.filter((p) => p.state === "ok");
  const byPlace = new Map<string, Accumulator>();

  for (const point of scored) {
    for (const seen of point.sightings) {
      const entry: Accumulator = byPlace.get(seen.placeId) ?? {
        ranks: [],
        beats: 0,
        title: null,
        address: null,
        rating: null,
        reviewCount: null,
        category: null,
        additionalCategories: [],
      };
      entry.ranks.push(seen.rank);
      if (point.rank === null || seen.rank < point.rank) entry.beats++;
      entry.title ??= seen.title;
      entry.address ??= seen.address;
      entry.rating ??= seen.rating;
      entry.reviewCount ??= seen.reviewCount;
      if (entry.category === null && seen.category !== null) {
        entry.category = seen.category;
        entry.additionalCategories = seen.additionalCategories;
      }
      byPlace.set(seen.placeId, entry);
    }
  }

  return [...byPlace.entries()]
    .map(([placeId, a]): CompetitorRow => ({
      placeId,
      appearances: a.ranks.length,
      averageRank: round2(a.ranks.reduce((sum, r) => sum + r, 0) / a.ranks.length),
      bestRank: Math.min(...a.ranks),
      beatsSubjectAt: a.beats,
      beatsSubjectShare: round2(a.beats / scored.length),
      title: a.title,
      address: a.address,
      rating: a.rating,
      reviewCount: a.reviewCount,
      category: a.category,
      additionalCategories: a.additionalCategories,
    }))
    .sort(
      (x, y) =>
        y.beatsSubjectAt - x.beatsSubjectAt ||
        y.appearances - x.appearances ||
        x.averageRank - y.averageRank ||
        x.placeId.localeCompare(y.placeId),
    );
}

/** The first `count` rows of a table that is already ordered, for the "top competitors" lists. */
export function topCompetitors(table: readonly CompetitorRow[], count: number): CompetitorRow[] {
  return table.slice(0, Math.max(0, Math.floor(count)));
}

/**
 * Merges the tables of several keywords into one list of place identifiers worth profiling, most threatening first.
 * A business that outranks the subject for several keywords is ranked by its total, so the weekly profile refresh
 * spends its budget on the right ten.
 */
export function rankCompetitorsAcrossKeywords(tables: readonly (readonly CompetitorRow[])[], count: number): string[] {
  const totals = new Map<string, { beats: number; appearances: number }>();
  for (const table of tables) {
    for (const row of table) {
      const total = totals.get(row.placeId) ?? { beats: 0, appearances: 0 };
      total.beats += row.beatsSubjectAt;
      total.appearances += row.appearances;
      totals.set(row.placeId, total);
    }
  }
  return [...totals.entries()]
    .sort(([idA, a], [idB, b]) => b.beats - a.beats || b.appearances - a.appearances || idA.localeCompare(idB))
    .slice(0, Math.max(0, Math.floor(count)))
    .map(([placeId]) => placeId);
}
