import type { GeoPoint } from "../ports/domain";

/**
 * A heat map drawn over a real map, with no map library and no JavaScript in the browser. The map is a handful of standard
 * 256-pixel "slippy map" tiles laid out behind numbered pins; this file works out which tiles, and where every pin goes, in
 * Web Mercator (the projection those tiles use). Pure maths: the caller supplies the points and the size.
 */

/** The size of one tile, in pixels, in every standard tile set. */
export const TILE_SIZE = 256;

const MIN_ZOOM = 2;
const DEFAULT_MAX_ZOOM = 18;
const DEFAULT_PADDING = 0.12;
const MAX_LAT = 85.0511287798;

/** A position on the world map at a given zoom, in pixels from its top-left corner. */
export type WorldPixel = { readonly x: number; readonly y: number };

/** The world's width in pixels at a zoom. */
const worldSize = (zoom: number) => TILE_SIZE * 2 ** zoom;

/** Web Mercator position of a point at a zoom. Latitude is held inside the projection's limits. */
export function worldPixel(point: GeoPoint, zoom: number): WorldPixel {
  const size = worldSize(zoom);
  const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, point.lat));
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((point.lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

/** One tile to draw, placed in pixels from the view's top-left corner. */
export type MapTile = {
  readonly z: number;
  /** The tile column to request, wrapped into the valid range so the date line works. */
  readonly x: number;
  readonly y: number;
  readonly left: number;
  readonly top: number;
};

/** A square map view: its zoom, the tiles that cover it, and the origin used to place pins. */
export type MapView = {
  readonly zoom: number;
  /** Side of the square view, in the pixels the maths used (tiles are 256 of them). */
  readonly size: number;
  readonly tiles: readonly MapTile[];
  /** World pixel of the view's top-left corner, with x measured from the first point so the date line never splits a grid. */
  readonly origin: WorldPixel;
  readonly reference: WorldPixel;
};

/** Difference between two x positions on a world that wraps, taking the short way round. */
function wrapDelta(delta: number, world: number): number {
  return ((((delta + world / 2) % world) + world) % world) - world / 2;
}

/**
 * Chooses the largest zoom at which every point, plus a margin, fits inside a square view of `size` pixels, centres the view on
 * the points, and lists the tiles needed. Points on both sides of the date line are handled. Tiles above or below the map are
 * left out; tile columns are wrapped.
 */
export function fitMapView(
  points: readonly GeoPoint[],
  options: { size: number; padding?: number; maxZoom?: number },
): MapView {
  if (points.length === 0) throw new RangeError("fitMapView needs at least one point");
  const padding = options.padding ?? DEFAULT_PADDING;
  const maxZoom = options.maxZoom ?? DEFAULT_MAX_ZOOM;
  const usable = options.size * (1 - 2 * padding);

  const spanAt = (zoom: number) => {
    const ref = worldPixel(points[0], zoom);
    const world = worldSize(zoom);
    let minX = 0;
    let maxX = 0;
    let minY = ref.y;
    let maxY = ref.y;
    for (const p of points) {
      const px = worldPixel(p, zoom);
      const dx = wrapDelta(px.x - ref.x, world);
      minX = Math.min(minX, dx);
      maxX = Math.max(maxX, dx);
      minY = Math.min(minY, px.y);
      maxY = Math.max(maxY, px.y);
    }
    return { ref, minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
  };

  let zoom = MIN_ZOOM;
  for (let z = maxZoom; z >= MIN_ZOOM; z--) {
    const span = spanAt(z);
    if (span.width <= usable && span.height <= usable) {
      zoom = z;
      break;
    }
  }

  const span = spanAt(zoom);
  const centreX = span.ref.x + (span.minX + span.maxX) / 2;
  const centreY = (span.minY + span.maxY) / 2;
  const origin = { x: centreX - options.size / 2, y: centreY - options.size / 2 };

  const tilesPerSide = 2 ** zoom;
  const firstCol = Math.floor(origin.x / TILE_SIZE);
  const lastCol = Math.floor((origin.x + options.size) / TILE_SIZE);
  const firstRow = Math.floor(origin.y / TILE_SIZE);
  const lastRow = Math.floor((origin.y + options.size) / TILE_SIZE);
  const tiles: MapTile[] = [];
  for (let row = firstRow; row <= lastRow; row++) {
    if (row < 0 || row >= tilesPerSide) continue;
    for (let col = firstCol; col <= lastCol; col++) {
      tiles.push({ z: zoom, x: ((col % tilesPerSide) + tilesPerSide) % tilesPerSide, y: row, left: col * TILE_SIZE - origin.x, top: row * TILE_SIZE - origin.y });
    }
  }
  return { zoom, size: options.size, tiles, origin, reference: span.ref };
}

/**
 * The one view definition the heat map's pins and every background picture are built from. Pins are placed in this view and a base
 * map is drawn for this view, so the two always line up. The highest zoom is 15 because that is the most detailed level the open map
 * data has, so no background ever needs more detail than exists.
 */
export const HEAT_MAP_VIEW = { size: 512, maxZoom: 15 } as const;

/** The heat map's view for a set of grid points. Use this everywhere, never `fitMapView` with other numbers. */
export function fitHeatMapView(points: readonly GeoPoint[]): MapView {
  return fitMapView(points, HEAT_MAP_VIEW);
}

/**
 * The name a stored base map picture is filed under: the look it was drawn with, plus everything about the view that decides what
 * it shows (zoom, size and where the view's corner sits). The same grid always gives the same key, a different grid or a restyle
 * gives a new one, so pictures are never reused wrongly and never drawn twice.
 */
export function basemapKey(view: Pick<MapView, "zoom" | "size" | "origin">, styleVersion: number): string {
  return `v${styleVersion}-z${view.zoom}-s${view.size}-x${view.origin.x.toFixed(2)}-y${view.origin.y.toFixed(2)}`;
}

/** The only shape a key can have. Anything else (from a link, say) is refused before it reaches the database. */
export const BASEMAP_KEY_PATTERN = /^v\d{1,4}-z\d{1,2}-s\d{2,4}-x-?\d{1,10}\.\d{2}-y-?\d{1,10}\.\d{2}$/;

/** Where a point sits in the view, as percentages of its width and height (0 is the left or top edge). */
export function pinPosition(view: MapView, point: GeoPoint): { leftPct: number; topPct: number } {
  const px = worldPixel(point, view.zoom);
  const world = worldSize(view.zoom);
  const x = view.reference.x + wrapDelta(px.x - view.reference.x, world) - view.origin.x;
  const y = px.y - view.origin.y;
  return { leftPct: (x / view.size) * 100, topPct: (y / view.size) * 100 };
}

/** Pixel distance between two points on the view. Used to size pins to the gap between neighbours. */
export function pixelDistance(view: MapView, a: GeoPoint, b: GeoPoint): number {
  const pa = pinPosition(view, a);
  const pb = pinPosition(view, b);
  return (Math.hypot(pa.leftPct - pb.leftPct, pa.topPct - pb.topPct) / 100) * view.size;
}

/** Earth's circumference at the equator in metres (Web Mercator). */
const EQUATOR_M = 40_075_016.686;

/** Metres on the ground that one pixel covers at a zoom and latitude, for a view built from 256-pixel tiles. */
export function metersPerPixel(zoom: number, latitude: number): number {
  const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, latitude));
  return (EQUATOR_M * Math.cos((lat * Math.PI) / 180)) / (TILE_SIZE * 2 ** zoom);
}

/** A scale bar: a round distance, how wide it is drawn (percent of the view), and its label ("500 m", "2 km"). */
export type ScaleBar = { readonly meters: number; readonly widthPct: number; readonly label: string };

/** The 1, 2 or 5 times a power of ten that is the largest not above `meters`. */
function roundDown125(meters: number): number {
  const power = 10 ** Math.floor(Math.log10(meters));
  for (const step of [5, 2, 1]) if (step * power <= meters) return step * power;
  return power;
}

function distanceLabel(meters: number): string {
  return meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
}

/**
 * A scale bar for a view, no wider than `maxFraction` of its width, with a round length. It lets a flat background (no map
 * tiles) still say how big the area is. Pure: it needs only the view and the latitude of its centre.
 */
export function scaleBar(view: MapView, latitude: number, maxFraction = 0.3): ScaleBar {
  const perPixel = metersPerPixel(view.zoom, latitude);
  const meters = roundDown125(view.size * maxFraction * perPixel);
  return { meters, widthPct: (meters / perPixel / view.size) * 100, label: distanceLabel(meters) };
}

/** Fills a tile address template such as `https://tiles.example/{z}/{x}/{y}.png`. */
export function tileUrl(template: string, tile: Pick<MapTile, "z" | "x" | "y">): string {
  return template.replace("{z}", String(tile.z)).replace("{x}", String(tile.x)).replace("{y}", String(tile.y));
}
