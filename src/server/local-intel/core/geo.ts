import { GRID_BOUNDS } from "../config/scan-settings";
import { DEFAULT_LIMIT_BOUNDS } from "../config/limits";
import type { GeoPoint, GridPoint } from "../ports/domain";
import { LocalIntelCoreError } from "./errors";

/*
 * Grid and distance maths, ported from the MIT-licensed OpenGMB project (packages/core/src/geogrid/math.ts,
 * Copyright (c) 2026 Synectus Private Limited), then changed: bounds are passed in instead of read from a global,
 * longitudes wrap at the antimeridian, and distances can be shown in kilometres or miles.
 */

/** Mean Earth radius in metres. */
export const EARTH_RADIUS_M = 6_371_008.8;

const METRES_PER_KM = 1_000;
const METRES_PER_MILE = 1_609.344;
/** Beyond this latitude a metre of longitude shrinks towards zero and a grid stops being square. */
const MAX_ABS_LAT = 85;
const MAX_ABS_LNG = 180;
const FULL_TURN_DEG = 360;
const HALF_TURN_DEG = 180;

/** The unit a distance is shown in. Stored distances are always metres. */
export type DistanceUnit = "km" | "mi";

/** The limits a grid request is checked against. */
export type GridBounds = {
  readonly minGridSize: number;
  readonly maxGridSize: number;
  readonly minRadiusM: number;
  readonly maxRadiusM: number;
};

/** Grid bounds built from the configured floors and ceilings. A plan may pass tighter ones. */
export const DEFAULT_GRID_BOUNDS: GridBounds = {
  minGridSize: GRID_BOUNDS.minGridSize,
  maxGridSize: DEFAULT_LIMIT_BOUNDS.ceilings.gridSize,
  minRadiusM: GRID_BOUNDS.minRadiusM,
  maxRadiusM: DEFAULT_LIMIT_BOUNDS.ceilings.maxRadiusM,
};

const toRadians = (degrees: number) => (degrees * Math.PI) / HALF_TURN_DEG;
const toDegrees = (radians: number) => (radians * HALF_TURN_DEG) / Math.PI;

/** Wraps a longitude into [-180, 180) so a grid near the date line still has valid points. */
function wrapLongitude(lng: number): number {
  return ((((lng + MAX_ABS_LNG) % FULL_TURN_DEG) + FULL_TURN_DEG) % FULL_TURN_DEG) - MAX_ABS_LNG;
}

/** Great-circle distance between two points, in metres. */
export function haversineM(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** True when `size` is a whole, odd number inside the bounds, so the grid has a centre point. */
export function isValidGridSize(size: number, bounds: GridBounds = DEFAULT_GRID_BOUNDS): boolean {
  return Number.isInteger(size) && size >= bounds.minGridSize && size <= bounds.maxGridSize && size % 2 === 1;
}

/** Distance between neighbouring grid points, in metres. */
export function gridStepM(size: number, radiusM: number): number {
  return radiusM / ((size - 1) / 2);
}

/**
 * A square grid of search points centred on `center`. `radiusM` is the distance from the centre to the middle of each
 * edge. Row 0 is the northern row and column 0 the western column. Points are placed by walking north and east along
 * the sphere, so the shape holds at any latitude short of the poles.
 */
export function buildGrid(
  params: { readonly center: GeoPoint; readonly size: number; readonly radiusM: number },
  bounds: GridBounds = DEFAULT_GRID_BOUNDS,
): GridPoint[] {
  const { center, size, radiusM } = params;
  if (!isValidGridSize(size, bounds)) {
    throw new LocalIntelCoreError(
      "INVALID_INPUT",
      `Grid size must be an odd whole number from ${bounds.minGridSize} to ${bounds.maxGridSize}`,
    );
  }
  if (!Number.isFinite(radiusM) || radiusM < bounds.minRadiusM || radiusM > bounds.maxRadiusM) {
    throw new LocalIntelCoreError(
      "INVALID_INPUT",
      `Radius must be ${bounds.minRadiusM} to ${bounds.maxRadiusM} metres`,
    );
  }
  if (!Number.isFinite(center.lat) || !Number.isFinite(center.lng) || Math.abs(center.lat) > MAX_ABS_LAT || Math.abs(center.lng) > MAX_ABS_LNG) {
    throw new LocalIntelCoreError("INVALID_INPUT", `Latitude must be within +/-${MAX_ABS_LAT} and longitude within +/-${MAX_ABS_LNG}`);
  }

  const half = (size - 1) / 2;
  const step = gridStepM(size, radiusM);
  const points: GridPoint[] = [];
  for (let row = 0; row < size; row++) {
    const lat = center.lat + toDegrees(((half - row) * step) / EARTH_RADIUS_M);
    const metresPerDegreeLng = EARTH_RADIUS_M * Math.cos(toRadians(lat));
    for (let col = 0; col < size; col++) {
      const lng = wrapLongitude(center.lng + toDegrees(((col - half) * step) / metresPerDegreeLng));
      points.push({ row, col, lat, lng });
    }
  }
  return points;
}

/** Kilometres to metres. */
export function kmToMetres(km: number): number {
  return km * METRES_PER_KM;
}

/** Miles to metres. */
export function milesToMetres(miles: number): number {
  return miles * METRES_PER_MILE;
}

/** Metres to kilometres. */
export function metresToKm(metres: number): number {
  return metres / METRES_PER_KM;
}

/** Metres to miles. */
export function metresToMiles(metres: number): number {
  return metres / METRES_PER_MILE;
}

/** A distance for a screen: one decimal under 10, whole numbers above, in the unit the user chose ("5 km", "3.1 mi"). */
export function formatDistance(metres: number, unit: DistanceUnit): string {
  const value = unit === "km" ? metresToKm(metres) : metresToMiles(metres);
  const shown = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${shown} ${unit}`;
}
