import type { GeoPoint, MapsResultItem, PointOutcome, Sighting } from "@/server/local-intel/ports/domain";
import type { DistanceUnit } from "@/server/local-intel/core/geo";

/**
 * Fixtures for the local-intel unit tests. They cover two countries on purpose (rule 42): one working in kilometres
 * and one in miles. Nothing here is imported by `src/`; the module has no fake-data path (rule 16).
 */

/** A market a test can run in. */
export type FixtureMarket = {
  readonly country: string;
  readonly unit: DistanceUnit;
  readonly center: GeoPoint;
  readonly subjectPlaceId: string;
};

/** Central Delhi, India: distances in kilometres. */
export const MARKET_IN: FixtureMarket = {
  country: "IN",
  unit: "km",
  center: { lat: 28.6139, lng: 77.209 },
  subjectPlaceId: "place-in-subject",
};

/** Lower Manhattan, United States: distances in miles. */
export const MARKET_US: FixtureMarket = {
  country: "US",
  unit: "mi",
  center: { lat: 40.7128, lng: -74.006 },
  subjectPlaceId: "place-us-subject",
};

/** Both markets, for `describe.each`. */
export const MARKETS: readonly FixtureMarket[] = [MARKET_IN, MARKET_US];

/** One Maps result item, with sensible blanks. */
export function item(position: number, placeId: string | null, overrides: Partial<MapsResultItem> = {}): MapsResultItem {
  return {
    position,
    placeId,
    title: placeId === null ? null : `Business ${placeId}`,
    address: null,
    rating: null,
    reviewCount: null,
    category: null,
    additionalCategories: [],
    ...overrides,
  };
}

/** One sighting (a competitor at a point), with sensible blanks. */
export function sighting(placeId: string, rank: number, overrides: Partial<Sighting> = {}): Sighting {
  return {
    placeId,
    rank,
    title: `Business ${placeId}`,
    address: null,
    rating: null,
    reviewCount: null,
    category: null,
    additionalCategories: [],
    ...overrides,
  };
}

/** A scored point with a usable answer. */
export function okPoint(rank: number | null, sightings: readonly Sighting[] = []): PointOutcome {
  return { state: "ok", rank, sightings };
}
