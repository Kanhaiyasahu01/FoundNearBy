import { FetchSource, PMTiles } from "pmtiles";
import { LocalIntelRetryableError } from "../../ports/errors";
import type { BasemapProvider, BasemapView, RenderedBasemap } from "../../ports/basemap-provider";
import { decodeTile } from "./decode";
import { PAINT_STYLE_VERSION, paintBasemap, type PlacedTile } from "./paint";

/** Where vector map tiles come from. The only thing the painter needs to know about the map data. */
export interface TileSource {
  /** One tile's bytes, already decompressed, or null when the map has no tile there (open sea, for example). */
  getTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<Uint8Array | null>;
}

/** Tiles fetched at the same time for one view. A view needs about nine. */
const CONCURRENCY = 6;
/** The credit the map data requires wherever a picture made from it is shown. */
const ATTRIBUTION = "© OpenStreetMap";
const ATTRIBUTION_URL = "https://www.openstreetmap.org/copyright";

/** A tile source over a single `.pmtiles` file, read with small range requests. The map is never downloaded whole. */
export function pmtilesTileSource(archive: Pick<PMTiles, "getZxy">): TileSource {
  return {
    async getTile(z, x, y, signal) {
      const tile = await archive.getZxy(z, x, y, signal);
      return tile === undefined ? null : new Uint8Array(tile.data);
    },
  };
}

/** A tile source over a `.pmtiles` file at an https address (a copy in our own storage, or any host that allows range requests). */
export function remotePmtilesSource(url: string): TileSource {
  return pmtilesTileSource(new PMTiles(new FetchSource(url)));
}

/**
 * Draws base maps from vector map tiles. Reads the nine or so tiles a view needs, decodes them and paints them as one SVG. A tile
 * the map does not have counts as empty ground; a source that cannot be reached throws `LocalIntelRetryableError` so nothing wrong is stored.
 */
export function createProtomapsBasemap(deps: { readonly source: TileSource }): BasemapProvider {
  return {
    styleVersion: PAINT_STYLE_VERSION,
    async render(view: BasemapView, signal?: AbortSignal): Promise<RenderedBasemap> {
      const placed: PlacedTile[] = [];
      try {
        for (let at = 0; at < view.tiles.length; at += CONCURRENCY) {
          const batch = view.tiles.slice(at, at + CONCURRENCY);
          const bytes = await Promise.all(batch.map((t) => deps.source.getTile(t.z, t.x, t.y, signal)));
          batch.forEach((t, i) => {
            const data = bytes[i];
            placed.push(data === null ? { left: t.left, top: t.top, extent: 4096, layers: {} } : decodeTile(data, t));
          });
        }
      } catch (error) {
        if (error instanceof LocalIntelRetryableError) throw error;
        throw new LocalIntelRetryableError("the map data could not be read");
      }
      return { svg: paintBasemap(view, placed), attribution: ATTRIBUTION, attributionUrl: ATTRIBUTION_URL };
    },
  };
}
