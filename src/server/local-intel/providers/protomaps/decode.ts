import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import type { PlacedTile, TileFeature } from "./paint";

/**
 * The layers the painter uses. Buildings, shops, boundaries and transit are left out on purpose (size, and clutter under a pin).
 * The satellite land-cover layer is left out too: it comes from a different source that needs its own credit, and every map we
 * draw is credited to OpenStreetMap alone.
 */
const WANTED_LAYERS = ["earth", "landuse", "natural", "water", "roads", "places"] as const;

/** The properties the painter reads, kept so the decoded tile stays small. */
const WANTED_PROPS = ["kind", "kind_detail", "name", "name:en", "ref", "min_zoom", "population_rank"] as const;

const GEOMETRY: Record<number, TileFeature["geometry"] | undefined> = { 1: "point", 2: "line", 3: "polygon" };

/**
 * Reads one vector tile (already decompressed bytes) into plain objects the painter can use, placed in the view. Features of
 * an unknown geometry type are skipped. Pure and synchronous.
 */
export function decodeTile(bytes: Uint8Array, placement: { readonly left: number; readonly top: number }): PlacedTile {
  const tile = new VectorTile(new Pbf(bytes));
  const layers: Record<string, TileFeature[]> = {};
  let extent = 4096;
  for (const name of WANTED_LAYERS) {
    const layer = tile.layers[name];
    if (layer === undefined) continue;
    extent = layer.extent;
    const features: TileFeature[] = [];
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const geometry = GEOMETRY[feature.type];
      if (geometry === undefined) continue;
      const props: Record<string, string | number | boolean | null | undefined> = {};
      for (const key of WANTED_PROPS) {
        const value = feature.properties[key];
        if (value !== undefined) props[key] = value;
      }
      features.push({
        geometry,
        rings: feature.loadGeometry().map((ring) => ring.map((p): readonly [number, number] => [p.x, p.y])),
        props,
      });
    }
    layers[name] = features;
  }
  return { left: placement.left, top: placement.top, extent, layers };
}
