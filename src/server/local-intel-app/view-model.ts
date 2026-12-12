import {
  buildCompetitorTable,
  MAPS_SCAN,
  rankBand,
  summarizePoints,
  topCompetitors,
  type CompetitorRow,
  type PointOutcome,
  type PointRecord,
  type RankBand,
  type RunRecord,
  type RunSummary,
} from "@/server/local-intel";

/**
 * What the Maps ranking screen draws, computed from a run's stored points by the module's own pure functions. Nothing here
 * invents a number: a point that is pending, failed or unavailable stays that, and "not found" stays "not found".
 */

/** One square of the heat map. */
export type GridCell = {
  readonly row: number;
  readonly col: number;
  /** Where the pin goes on a map. */
  readonly lat: number;
  readonly lng: number;
  readonly band: RankBand;
  /** What is printed in the square: the rank, a dash for "not found", or a mark for a point without an answer. */
  readonly label: string;
  /** A sentence for screen readers and the tooltip. */
  readonly description: string;
};

const BAND_WORDS: Record<RankBand, string> = {
  top: "ranked in the top 3",
  good: "ranked 4 to 10",
  deep: "ranked below 10",
  not_found: "not found in the top 20",
  pending: "still waiting for a result",
  failed: "no result (the search failed)",
  unavailable: "not available in this market",
};

/** Short text printed inside a pin: the rank, "20+" when not found in the top 20, or a mark when there is no answer. */
function labelFor(point: PointRecord, band: RankBand): string {
  if (band === "not_found") return `${MAPS_SCAN.depth}+`;
  if (band === "pending") return "…";
  if (band === "failed" || band === "unavailable") return "!";
  return String(point.rank);
}

/** The grid as rows of cells, row 0 at the top (north). */
export function buildGridCells(points: readonly PointRecord[], gridSize: number): GridCell[][] {
  const rows: GridCell[][] = Array.from({ length: gridSize }, () => []);
  for (const point of [...points].sort((a, b) => a.row - b.row || a.col - b.col)) {
    const band = rankBand(point);
    rows[point.row]?.push({
      row: point.row,
      col: point.col,
      lat: point.lat,
      lng: point.lng,
      band,
      label: labelFor(point, band),
      description: `Row ${point.row + 1}, column ${point.col + 1}: ${BAND_WORDS[band]}${band === "top" || band === "good" || band === "deep" ? ` (position ${point.rank})` : ""}`,
    });
  }
  return rows;
}

const asOutcome = (p: PointRecord): PointOutcome => ({ state: p.state, rank: p.rank, sightings: p.sightings });

/** The headline numbers for the run's points. */
export function summarizeRunPoints(points: readonly PointRecord[]): RunSummary {
  return summarizePoints(points);
}

/**
 * The official Google Maps link for a place id (https://developers.google.com/maps/documentation/urls/get-started). It lets an
 * owner see who a competitor is by opening Google Maps themselves, so no name has to be stored by us. The `query` value is
 * required by Google and ignored when a place id is given.
 */
export function googleMapsPlaceUrl(placeId: string): string {
  return `https://www.google.com/maps/search/?api=1&query=Google&query_place_id=${encodeURIComponent(placeId)}`;
}

/** A competitor as the screen lists it. `name` is null until the storage decision lets names be kept. */
export type CompetitorView = {
  readonly placeId: string;
  /** Opens this business on Google Maps. */
  readonly mapsUrl: string;
  readonly name: string | null;
  /** Short stand-in shown when there is no name, so rows can still be told apart. */
  readonly shortId: string;
  readonly beatsYouAt: number;
  readonly scoredPoints: number;
  readonly appearances: number;
  readonly averageRank: number;
  readonly bestRank: number;
  readonly rating: number | null;
  readonly reviewCount: number | null;
  readonly category: string | null;
};

/** The top competitors by how often they outrank the business, with the point counts the screen needs. */
export function buildCompetitorViews(points: readonly PointRecord[], count: number): CompetitorView[] {
  const outcomes = points.map(asOutcome);
  const scored = outcomes.filter((o) => o.state === "ok").length;
  return topCompetitors(buildCompetitorTable(outcomes), count).map((row: CompetitorRow) => ({
    placeId: row.placeId,
    mapsUrl: googleMapsPlaceUrl(row.placeId),
    name: row.title,
    shortId: row.placeId.slice(-6),
    beatsYouAt: row.beatsSubjectAt,
    scoredPoints: scored,
    appearances: row.appearances,
    averageRank: row.averageRank,
    bestRank: row.bestRank,
    rating: row.rating,
    reviewCount: row.reviewCount,
    category: row.category,
  }));
}

/**
 * The comparison of two scans in one honest sentence. `change` is the move in average position, negative meaning the business
 * moved up; `since` finishes the sentence ("the first scan", "the previous scan").
 */
export function describeRankChange(change: number | null, since: string): string {
  if (change === null) return "The average position could not be compared.";
  if (change === 0) return `Your average position has not changed since ${since}.`;
  const places = Math.abs(change);
  const word = `place${places === 1 ? "" : "s"}`;
  return change < 0
    ? `Your average position improved by ${places} ${word} since ${since}.`
    : `Your average position is ${places} ${word} lower than at ${since}.`;
}

/**
 * A leading competitor's "improvement percentage" as the owner reads it: a signed percentage with one decimal and thousands separators
 * ("+281.5%", "-93.3%"), or "0%" when nothing changed. Null when there is no percentage to show (the business started with no click
 * share, or a scan has no answers), so the screen shows nothing instead of a made-up figure.
 */
export function formatImprovement(percent: number | null): string | null {
  if (percent === null || !Number.isFinite(percent)) return null;
  const rounded = Math.round(percent * 10) / 10;
  if (rounded === 0) return "0%";
  const text = Math.abs(rounded).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${rounded > 0 ? "+" : "-"}${text}%`;
}

/**
 * A short line for the Average position tile: an arrow and how far the average moved. `change` is the move in average position
 * (negative = the business moved up); null when there is nothing to compare, so the tile says nothing instead of guessing.
 */
export function shortRankMove(change: number | null | undefined, since: string): string | null {
  if (change === null || change === undefined) return null;
  if (change === 0) return `→ Same as ${since}`;
  const places = Math.abs(change);
  const word = `place${places === 1 ? "" : "s"}`;
  return change < 0 ? `↑ ${places} ${word} better than ${since}` : `↓ ${places} ${word} worse than ${since}`;
}

/**
 * Why two scans cannot be compared, in plain words, instead of showing a made-up difference. `earlier` names the older scan
 * ("the first scan", "the previous scan").
 */
export function explainNotComparable(reason: string, earlier = "the first scan"): string {
  switch (reason) {
    case "different_settings":
      return `The grid, area or map location changed since ${earlier}, so the two maps cannot be compared fairly.`;
    case "different_method":
      return `The way positions are calculated changed since ${earlier}, so the two cannot be compared.`;
    case "different_data_source":
      return `${earlier.charAt(0).toUpperCase()}${earlier.slice(1)} used different data, so the two cannot be compared.`;
    case "not_scored":
      return "One of the two scans has no finished points, so there is nothing to compare.";
    default:
      return "These two scans cannot be compared.";
  }
}

/** What must match for two scans to be compared fairly: grid, radius, centre, method and data source. */
export function runSignature(run: RunRecord) {
  return {
    gridSize: run.gridSize,
    radiusM: run.radiusM,
    centerLat: run.centerLat,
    centerLng: run.centerLng,
    methodologyVersion: run.methodologyVersion,
    dataSource: run.dataSource,
  };
}

/** The name an owner knows their area by: the locality when there is one, else the city, else nothing (never a blank label). */
export function areaNameOf(location: { locality?: string | null; city?: string | null } | null | undefined): string | null {
  return location?.locality?.trim() || location?.city?.trim() || null;
}

/** Who ranks at one point, best first, for the tap-a-point drill-down. */
export function sightingsAtPoint(points: readonly PointRecord[], row: number, col: number): PointRecord["sightings"] {
  return points.find((p) => p.row === row && p.col === col)?.sightings ?? [];
}

/** "r-c" in a link, or null if the text is not a valid point. */
export function parsePointParam(text: string | undefined, gridSize: number): { row: number; col: number } | null {
  const match = text?.match(/^(\d{1,2})-(\d{1,2})$/);
  if (!match) return null;
  const row = Number(match[1]);
  const col = Number(match[2]);
  return row < gridSize && col < gridSize ? { row, col } : null;
}
