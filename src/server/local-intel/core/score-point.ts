import { MAPS_SCAN } from "../config/scan-settings";
import type { MapsResultItem, PointOutcome, Sighting } from "../ports/domain";
import { LocalIntelCoreError } from "./errors";

/** What was set aside while scoring one point, so a skip is counted and never silent (rule 18). */
export type SkippedItems = {
  /** No place identifier, so the business cannot be matched. Never guessed by name. */
  readonly noPlaceId: number;
  /** The position was not a whole number from 1 up. */
  readonly invalidPosition: number;
  /** Beyond the depth the scan asked for (a backend may ignore the requested depth and return more). */
  readonly beyondDepth: number;
};

/** The scored point plus what was skipped. */
export type ScoredPoint = { readonly outcome: PointOutcome; readonly skipped: SkippedItems };

/**
 * Scores one grid point from the Maps results returned for it: where the subject ranks, and who else was seen.
 * The subject is matched by place identifier only. If it is absent from the results the rank is null, which means
 * "not found here", not "unknown". A business listed twice keeps its best position.
 */
export function scorePoint(
  items: readonly MapsResultItem[],
  subjectPlaceId: string,
  depth: number = MAPS_SCAN.depth,
): ScoredPoint {
  if (subjectPlaceId.trim() === "") {
    // Rule 23: never run, or score, a scan that cannot be matched to the subject.
    throw new LocalIntelCoreError("INVALID_INPUT", "A subject place id is required to score a point");
  }

  let noPlaceId = 0;
  let invalidPosition = 0;
  let beyondDepth = 0;
  let subjectRank: number | null = null;
  const best = new Map<string, Sighting>();

  for (const item of items) {
    if (!Number.isInteger(item.position) || item.position < 1) {
      invalidPosition++;
      continue;
    }
    if (item.position > depth) {
      beyondDepth++;
      continue;
    }
    const placeId = item.placeId?.trim() ?? "";
    if (placeId === "") {
      noPlaceId++;
      continue;
    }
    if (placeId === subjectPlaceId) {
      subjectRank = subjectRank === null ? item.position : Math.min(subjectRank, item.position);
      continue;
    }
    const seen = best.get(placeId);
    if (seen === undefined || item.position < seen.rank) {
      best.set(placeId, {
        placeId,
        rank: item.position,
        title: item.title,
        address: item.address,
        rating: item.rating,
        reviewCount: item.reviewCount,
        category: item.category,
        additionalCategories: item.additionalCategories,
      });
    }
  }

  const sightings = [...best.values()].sort((a, b) => a.rank - b.rank || a.placeId.localeCompare(b.placeId));
  return {
    outcome: { state: "ok", rank: subjectRank, sightings },
    skipped: { noPlaceId, invalidPosition, beyondDepth },
  };
}

/** The outcome for a point that has no usable answer. Its rank is never counted as "not found". */
export function unscoredPoint(state: Exclude<PointOutcome["state"], "ok">): PointOutcome {
  return { state, rank: null, sightings: [] };
}
