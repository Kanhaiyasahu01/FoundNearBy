/**
 * Draws a base map as one SVG, from vector map tiles that were already decoded. Pure: no network, no clock, no randomness, so
 * the same tiles always give the same picture. The picture is drawn once for an area and stored, never per page view.
 *
 * Scope on purpose: land, parks, water, roads, and a few labels (places, lakes and rivers, big road numbers). No buildings,
 * paths at low zoom or shops: they would make the file large and cluttered under a ranking pin. Text uses the visitor's own
 * fonts, so no font files are needed. Every name is XML-escaped before it goes into the file.
 */

/** One decoded map feature: its kind of geometry, the rings or points in tile units, and its properties. */
export type TileFeature = {
  readonly geometry: "point" | "line" | "polygon";
  /** Points are rings of one point each; lines and polygons are lists of points in tile units (0 to `extent`). */
  readonly rings: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  readonly props: Readonly<Record<string, string | number | boolean | null | undefined>>;
};

/** A decoded tile placed in the view: `left` and `top` are where its corner sits, in view pixels. */
export type PlacedTile = {
  readonly left: number;
  readonly top: number;
  readonly extent: number;
  readonly layers: Readonly<Record<string, readonly TileFeature[]>>;
};

/** The part of a map view the painter needs. */
export type PaintView = { readonly zoom: number; readonly size: number };

/** Bump when the look changes, so stored pictures are drawn again. */
export const PAINT_STYLE_VERSION = 1;

const TILE_PX = 256;
const PALETTE = {
  land: "#f2efe9",
  water: "#aadaff",
  waterText: "#4b87b8",
  text: "#3c4043",
  halo: "#ffffff",
  rail: "#a7a39b",
} as const;

/** Colours of the land uses worth drawing, in the order they are drawn (lighter ground first). */
const LANDUSE_FILL: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["#e8eddc", ["farmland", "farmyard", "meadow", "orchard", "vineyard", "allotments", "scrub", "heath"]],
  ["#dfe9d3", ["residential_green", "grass", "village_green", "recreation_ground", "playground", "dog_park", "pitch", "golf_course", "garden", "cemetery"]],
  ["#c8e6b0", ["park", "nature_reserve", "national_park", "protected_area", "forest", "wood", "natural_wood"]],
  ["#e5e0d8", ["industrial", "commercial", "retail", "military", "quarry", "railway", "aerodrome", "runway", "taxiway"]],
  ["#e1e2e8", ["school", "university", "college", "hospital", "stadium", "pier"]],
];

type RoadTier = "minor" | "medium" | "major" | "highway";
const TIER_ORDER: readonly RoadTier[] = ["minor", "medium", "major", "highway"];
/** Line widths at zoom 14, in view pixels: [casing, fill]. They scale with zoom. */
const TIER_WIDTH: Record<RoadTier, readonly [number, number]> = {
  minor: [2.4, 1.6],
  medium: [3.4, 2.4],
  major: [4.6, 3.4],
  highway: [6.2, 4.8],
};
const TIER_COLOUR: Record<RoadTier, readonly [string, string]> = {
  minor: ["#d4d0c8", "#ffffff"],
  medium: ["#d8c9a0", "#fff3c8"],
  major: ["#e6b25c", "#fbd98a"],
  highway: ["#d99a3a", "#f7b955"],
};
const MIN_ZOOM_FOR_TIER: Record<RoadTier, number> = { highway: 5, major: 8, medium: 12, minor: 13 };
const MIN_ZOOM_FOR_PATHS = 15;

const coord = (n: number) => String(Math.round(n * 10) / 10);

/** Escapes text for use inside an SVG, and removes control characters. */
export function escapeXml(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The way a tile feature is named on the map: English when the data has it, else the local name. */
export function labelOf(props: TileFeature["props"]): string | null {
  const raw = props["name:en"] ?? props.name;
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  return text === "" ? null : text.length > 40 ? `${text.slice(0, 39)}…` : text;
}

function roadTier(kind: unknown, detail: unknown): RoadTier | "path" | "rail" | null {
  if (kind === "highway") return "highway";
  if (kind === "major_road") return "major";
  if (kind === "medium_road") return "medium";
  if (kind === "minor_road") return "minor";
  if (kind === "path") return "path";
  if (kind === "rail" || detail === "rail") return "rail";
  return null;
}

const widthScale = (zoom: number) => Math.max(0.55, Math.min(2.2, 1.35 ** (zoom - 14)));

type Pt = readonly [number, number];
type Ring = readonly Pt[];

/**
 * Where a tile feature's rings land in the view. Points closer than `minGap` pixels to the one before are dropped (the last point
 * of a ring is always kept), which keeps a dense city's picture small without any visible change.
 */
function project(tile: PlacedTile, rings: TileFeature["rings"], minGap = 0): Ring[] {
  const scale = TILE_PX / tile.extent;
  return rings.map((ring) => {
    const out: Pt[] = [];
    ring.forEach(([x, y], i) => {
      const point: Pt = [tile.left + x * scale, tile.top + y * scale];
      const last = out[out.length - 1];
      if (last === undefined || i === ring.length - 1 || Math.hypot(point[0] - last[0], point[1] - last[1]) >= minGap) out.push(point);
    });
    return out;
  });
}

/** True when every point of the rings is far outside the view, so the feature can be left out. */
function isOutside(rings: readonly Ring[], size: number, margin: number): boolean {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return maxX < -margin || minX > size + margin || maxY < -margin || minY > size + margin;
}

function lineData(rings: readonly Ring[]): string {
  return rings.map((ring) => ring.map(([x, y], i) => `${i === 0 ? "M" : "L"}${coord(x)} ${coord(y)}`).join("")).join("");
}

/**
 * A polygon's outline as path data. Fills use the default non-zero rule, not even-odd: neighbouring tiles overlap slightly at their
 * edges, and even-odd would turn every overlap into a hole. The map data winds outer rings and holes in opposite directions, which
 * is exactly what the non-zero rule needs.
 */
function polygonData(rings: readonly Ring[]): string {
  return rings.filter((ring) => ring.length > 2).map((ring) => `${lineData([ring])}Z`).join("");
}

/** A growing set of text boxes, so labels never sit on top of each other. */
class LabelBoxes {
  private readonly boxes: Array<readonly [number, number, number, number]> = [];

  constructor(private readonly size: number) {}

  /** Reserves the box and returns true, or returns false when it is outside the view or overlaps one already placed. */
  take(cx: number, cy: number, width: number, height: number): boolean {
    const box = [cx - width / 2 - 2, cy - height / 2 - 2, cx + width / 2 + 2, cy + height / 2 + 2] as const;
    if (box[0] < 2 || box[1] < 2 || box[2] > this.size - 2 || box[3] > this.size - 2) return false;
    if (this.boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false;
    this.boxes.push(box);
    return true;
  }
}

type Label = { readonly text: string; readonly x: number; readonly y: number; readonly priority: number; readonly size: number; readonly kind: "place" | "water" | "road"; readonly angle: number };

const PLACE_PRIORITY: Record<string, number> = { city: 100, town: 80, village: 60, macrohood: 50, neighbourhood: 40, hamlet: 30 };
const PLACE_MIN_ZOOM: Record<string, number> = { city: 5, town: 8, village: 11, macrohood: 11, neighbourhood: 13, hamlet: 12 };

function placeLabels(tile: PlacedTile, zoom: number): Label[] {
  const out: Label[] = [];
  for (const feature of tile.layers.places ?? []) {
    const text = labelOf(feature.props);
    const detail = String(feature.props.kind_detail ?? feature.props.kind ?? "");
    const minZoom = PLACE_MIN_ZOOM[detail];
    if (text === null || minZoom === undefined || zoom < minZoom || feature.rings[0]?.[0] === undefined) continue;
    const [x, y] = project(tile, feature.rings)[0][0];
    const rank = Number(feature.props.population_rank ?? 0);
    out.push({ text, x, y, priority: PLACE_PRIORITY[detail] + rank, size: detail === "neighbourhood" || detail === "hamlet" ? 11 : detail === "city" ? 16 : 13, kind: "place", angle: 0 });
  }
  return out;
}

function waterLabels(tile: PlacedTile, zoom: number): Label[] {
  const out: Label[] = [];
  for (const feature of tile.layers.water ?? []) {
    const text = labelOf(feature.props);
    if (text === null || feature.geometry !== "point" || zoom < Number(feature.props.min_zoom ?? 0) || feature.rings[0]?.[0] === undefined) continue;
    const [x, y] = project(tile, feature.rings)[0][0];
    out.push({ text, x, y, priority: 20, size: 11, kind: "water", angle: 0 });
  }
  return out;
}

/** A label for each named or numbered road worth labelling: its longest stretch, turned to follow it. */
function roadLabels(tile: PlacedTile, zoom: number, size: number): Label[] {
  const out: Label[] = [];
  for (const feature of tile.layers.roads ?? []) {
    const tier = roadTier(feature.props.kind, feature.props.kind_detail);
    if (tier !== "highway" && tier !== "major" && !(tier === "medium" && zoom >= 14)) continue;
    const ref = feature.props.ref;
    const text = typeof ref === "string" && ref.trim() !== "" ? ref.trim().slice(0, 12) : labelOf(feature.props);
    if (text === null) continue;
    let best: { len: number; x: number; y: number; angle: number } | null = null;
    for (const ring of project(tile, feature.rings)) {
      for (let i = 1; i < ring.length; i++) {
        const [x1, y1] = ring[i - 1];
        const [x2, y2] = ring[i];
        const len = Math.hypot(x2 - x1, y2 - y1);
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        if (mx < 8 || my < 8 || mx > size - 8 || my > size - 8) continue;
        if (best === null || len > best.len) {
          let angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
          if (angle > 90) angle -= 180;
          if (angle < -90) angle += 180;
          best = { len, x: mx, y: my, angle };
        }
      }
    }
    if (best !== null && best.len >= text.length * 4.2) {
      out.push({ text, x: best.x, y: best.y, priority: tier === "highway" ? 15 : tier === "major" ? 12 : 8, size: 9, kind: "road", angle: Math.round(best.angle) });
    }
  }
  return out;
}

/** The most pictures drawn for one view: full detail, then three simpler ones, each leaving out more of the smallest features. */
const MAX_DETAIL = 3;
/**
 * A picture over this many characters is drawn again with less detail, so a dense city never makes a huge file. SVG text shrinks
 * to roughly a seventh when the server compresses it, so this is about 60 KB over the wire.
 */
export const DEFAULT_MAX_SVG_BYTES = 420_000;

/**
 * The base map for one view, as an SVG string. `view.size` is the picture's side in pixels (the SVG's own coordinate system is
 * 0 to size, so pins placed by percentage line up exactly). `tiles` are the decoded tiles that cover the view. If the picture is
 * larger than `maxBytes`, it is drawn again without the smallest roads, then without medium ones, then without land uses, until
 * it fits (or only the main roads and the water are left).
 */
export function paintBasemap(view: PaintView, tiles: readonly PlacedTile[], options: { readonly maxBytes?: number } = {}): string {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_SVG_BYTES;
  let svg = draw(view, tiles, 0);
  for (let detail = 1; detail <= MAX_DETAIL && svg.length > maxBytes; detail++) svg = draw(view, tiles, detail);
  return svg;
}

/** One picture at one level of detail (0 is the fullest). */
function draw(view: PaintView, tiles: readonly PlacedTile[], detail: number): string {
  const { zoom, size } = view;
  const margin = 40;
  const minGap = 0.7 + 0.5 * detail;
  const parts: string[] = [];
  const add = (d: string, attrs: string) => {
    if (d !== "") parts.push(`<path d="${d}" ${attrs}/>`);
  };

  // The sea and any water the map has no polygon for is the background; the earth is drawn on top of it as land.
  let earth = "";
  for (const tile of tiles) {
    for (const f of tile.layers.earth ?? []) {
      if (f.geometry === "polygon") earth += polygonData(project(tile, f.rings, minGap));
    }
  }
  add(earth, `fill="${PALETTE.land}"`);

  // Land uses, lighter ground first. The smallest map details drop out first when the picture is too big.
  for (const [fill, kinds] of detail >= MAX_DETAIL ? [] : LANDUSE_FILL) {
    let d = "";
    for (const tile of tiles) {
      for (const layerName of ["landuse", "natural"]) {
        for (const f of tile.layers[layerName] ?? []) {
          if (f.geometry !== "polygon" || !kinds.includes(String(f.props.kind))) continue;
          const rings = project(tile, f.rings, minGap);
          if (!isOutside(rings, size, margin)) d += polygonData(rings);
        }
      }
    }
    add(d, `fill="${fill}"`);
  }

  // Water: lakes and the sea, then rivers and canals as lines.
  let water = "";
  const rivers: Record<string, string> = { river: "", stream: "" };
  for (const tile of tiles) {
    for (const f of tile.layers.water ?? []) {
      const rings = project(tile, f.rings, minGap);
      if (isOutside(rings, size, margin)) continue;
      if (f.geometry === "polygon") water += polygonData(rings);
      else if (f.geometry === "line") {
        const kind = f.props.kind === "river" || f.props.kind === "canal" ? "river" : f.props.kind === "stream" || f.props.kind === "ditch" || f.props.kind === "drain" ? "stream" : null;
        if (kind !== null && (kind === "river" || (zoom >= 13 && detail === 0))) rivers[kind] += lineData(rings);
      }
    }
  }
  add(water, `fill="${PALETTE.water}"`);
  const scale = widthScale(zoom);
  add(rivers.river, `fill="none" stroke="${PALETTE.water}" stroke-width="${coord(2.6 * scale)}" stroke-linecap="round" stroke-linejoin="round"`);
  add(rivers.stream, `fill="none" stroke="${PALETTE.water}" stroke-width="${coord(1.2 * scale)}" stroke-linecap="round" stroke-linejoin="round"`);

  // Roads and railways.
  const byTier: Record<RoadTier, string> = { minor: "", medium: "", major: "", highway: "" };
  let rail = "";
  let paths = "";
  for (const tile of tiles) {
    for (const f of tile.layers.roads ?? []) {
      if (f.geometry !== "line") continue;
      const tier = roadTier(f.props.kind, f.props.kind_detail);
      if (tier === null) continue;
      if (tier === "path") {
        if (zoom < MIN_ZOOM_FOR_PATHS || detail >= 1) continue;
      } else if (tier === "rail") {
        if (zoom < 10) continue;
      } else if (zoom < MIN_ZOOM_FOR_TIER[tier] || (tier === "minor" && detail >= 1) || (tier === "medium" && detail >= 2)) continue;
      const rings = project(tile, f.rings, minGap);
      if (isOutside(rings, size, margin)) continue;
      if (tier === "path") paths += lineData(rings);
      else if (tier === "rail") rail += lineData(rings);
      else byTier[tier] += lineData(rings);
    }
  }
  add(rail, `fill="none" stroke="${PALETTE.rail}" stroke-width="${coord(1.2 * scale)}" stroke-dasharray="4 3"`);
  add(paths, `fill="none" stroke="#d9d4c9" stroke-width="${coord(0.8 * scale)}" stroke-dasharray="2 2"`);
  for (const tier of TIER_ORDER) {
    if (byTier[tier] === "") continue;
    const [casing, fill] = TIER_WIDTH[tier];
    const [casingColour, fillColour] = TIER_COLOUR[tier];
    const round = `fill="none" stroke-linecap="round" stroke-linejoin="round"`;
    add(byTier[tier], `${round} stroke="${casingColour}" stroke-width="${coord(casing * scale)}"`);
    add(byTier[tier], `${round} stroke="${fillColour}" stroke-width="${coord(fill * scale)}"`);
  }

  // Labels, most important first, none on top of another.
  const labels = tiles.flatMap((t) => [...placeLabels(t, zoom), ...waterLabels(t, zoom), ...roadLabels(t, zoom, size)]).sort((a, b) => b.priority - a.priority);
  const boxes = new LabelBoxes(size);
  const text: string[] = [];
  const seen = new Set<string>();
  for (const label of labels) {
    const key = `${label.kind}:${label.text}`;
    if (seen.has(key)) continue;
    const width = label.text.length * label.size * 0.6;
    if (!boxes.take(label.x, label.y, label.angle === 0 ? width : Math.min(width, label.size * 6), label.size * 1.3)) continue;
    seen.add(key);
    const colour = label.kind === "water" ? PALETTE.waterText : PALETTE.text;
    const style = label.kind === "water" ? ` font-style="italic"` : label.kind === "place" ? ` font-weight="600"` : "";
    const rotate = label.angle === 0 ? "" : ` transform="rotate(${label.angle} ${coord(label.x)} ${coord(label.y)})"`;
    text.push(`<text x="${coord(label.x)}" y="${coord(label.y)}" font-size="${label.size}" fill="${colour}"${style}${rotate}>${escapeXml(label.text)}</text>`);
  }
  const textGroup =
    text.length === 0
      ? ""
      : `<g font-family="Roboto, 'Helvetica Neue', Arial, sans-serif" text-anchor="middle" dominant-baseline="central" stroke="${PALETTE.halo}" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${text.join("")}</g>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Map background">` +
    `<rect width="${size}" height="${size}" fill="${earth === "" ? PALETTE.land : PALETTE.water}"/>${parts.join("")}${textGroup}</svg>`
  );
}
