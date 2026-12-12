import "server-only";

import { prisma } from "@/lib/prisma";
import {
  basemapKey,
  buildGrid,
  fitHeatMapView,
  listBasemapCredits,
  putBasemap,
  type BasemapCredit,
  type MapView,
  type RunRecord,
} from "@/server/local-intel";
import type { MapBase } from "@/server/local-intel-app/map-config";
import { LOCAL_INTEL_APP_REF, getLocalIntelRuntime } from "@/server/local-intel-app/runtime";

/** The route that serves a stored picture. */
export const BASEMAP_PATH = "/api/local-intel/basemap/";

/** The longest one picture may take to draw, so a slow map source can never hold a worker for long. */
const DRAW_TIMEOUT_MS = 45_000;

/** The area a heat map covers: where, how many points on a side, and how far out. Everything a base map picture depends on. */
export type MapArea = { readonly lat: number; readonly lng: number; readonly gridSize: number; readonly radiusM: number };

/** The area a finished or running scan covers. */
export const areaOfRun = (run: Pick<RunRecord, "centerLat" | "centerLng" | "gridSize" | "radiusM">): MapArea => ({
  lat: run.centerLat,
  lng: run.centerLng,
  gridSize: run.gridSize,
  radiusM: run.radiusM,
});

/**
 * The view the heat map's pins are placed on for an area, built the same way the screen builds it from the scan's points, so a
 * picture drawn for this view always lines up under the pins.
 */
export function viewOfArea(area: MapArea): MapView {
  return fitHeatMapView(buildGrid({ center: { lat: area.lat, lng: area.lng }, size: area.gridSize, radiusM: area.radiusM }));
}

/**
 * Draws the picture for an area and stores it, once. Does nothing (returns null) when no map data is set up. Throws
 * `LocalIntelRetryableError` when the map data cannot be reached, so the job retries and nothing wrong is stored.
 */
export async function drawBasemap(area: MapArea): Promise<string | null> {
  const provider = getLocalIntelRuntime()?.basemap ?? null;
  if (provider === null) return null;
  const view = viewOfArea(area);
  const key = basemapKey(view, provider.styleVersion);
  const picture = await provider.render(view, AbortSignal.timeout(DRAW_TIMEOUT_MS));
  await putBasemap(prisma, LOCAL_INTEL_APP_REF, { key, svg: picture.svg, attribution: picture.attribution, attributionUrl: picture.attributionUrl });
  return key;
}

/** Which background each area gets, and which areas still need a picture drawn. */
export type BasemapLookup = {
  readonly baseFor: (area: MapArea) => MapBase;
  readonly missing: readonly MapArea[];
};

/**
 * Chooses the background for each area. A paid tile provider, when one is set, wins; then our own stored picture; then the plain
 * background. One query for all areas, and it never loads the pictures themselves. An area with no picture yet is listed in `missing`
 * so the caller can have it drawn; until then it simply shows the plain background, never a broken image.
 */
export async function loadBasemaps(areas: readonly MapArea[], fallback: MapBase): Promise<BasemapLookup> {
  const provider = getLocalIntelRuntime()?.basemap ?? null;
  if (provider === null || fallback.kind === "tiles") return { baseFor: () => fallback, missing: [] };

  const keyOf = (area: MapArea) => basemapKey(viewOfArea(area), provider.styleVersion);
  const credits = await listBasemapCredits(prisma, LOCAL_INTEL_APP_REF, areas.map(keyOf));
  const seen = new Set<string>();
  const missing = areas.filter((area) => {
    const key = keyOf(area);
    if (credits.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    missing,
    baseFor: (area) => {
      const key = keyOf(area);
      const credit: BasemapCredit | undefined = credits.get(key);
      return credit === undefined ? fallback : { kind: "image", src: `${BASEMAP_PATH}${key}`, attribution: credit.attribution, attributionUrl: credit.attributionUrl };
    },
  };
}
