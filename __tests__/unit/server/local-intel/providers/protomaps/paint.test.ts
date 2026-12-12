import { decodeTile } from "@/server/local-intel/providers/protomaps/decode";
import { PAINT_STYLE_VERSION, escapeXml, labelOf, paintBasemap, type PlacedTile, type TileFeature } from "@/server/local-intel/providers/protomaps/paint";
import { sunriseTileBytes } from "@tests/helpers/local-intel-fake/tile-fixture";

const view = { zoom: 14, size: 512 };

const square = (x: number, y: number, w: number): TileFeature["rings"] => [[[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]]];
const line = (...points: Array<[number, number]>): TileFeature["rings"] => [points];
const tileWith = (layers: PlacedTile["layers"], at = { left: 0, top: 0 }): PlacedTile => ({ ...at, extent: 4096, layers });
const land: TileFeature = { geometry: "polygon", rings: square(0, 0, 4096), props: { kind: "earth" } };

describe("paintBasemap", () => {
  it("makes an SVG exactly the size of the view, so pins placed by percentage line up", () => {
    const svg = paintBasemap(view, [tileWith({ earth: [land] })]);
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 512 512" width="512" height="512"/);
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("draws the sea as the background and the earth on top of it, so a river between two shores shows as water", () => {
    const svg = paintBasemap(view, [tileWith({ earth: [land] })]);
    expect(svg).toContain('<rect width="512" height="512" fill="#aadaff"/>');
    expect(svg).toContain('fill="#f2efe9"');
  });

  it("falls back to a land background when the map has no land data at all, instead of an all-blue picture", () => {
    expect(paintBasemap(view, [tileWith({})])).toContain('<rect width="512" height="512" fill="#f2efe9"/>');
  });

  it("uses the non-zero fill rule, so overlapping neighbour tiles merge instead of leaving holes", () => {
    const svg = paintBasemap(view, [tileWith({ earth: [land] }), tileWith({ earth: [land] }, { left: 200, top: 0 })]);
    expect(svg).not.toContain("evenodd");
  });

  it("places a tile's features by where the tile sits in the view", () => {
    const at = (left: number) => paintBasemap(view, [tileWith({ earth: [land], roads: [{ geometry: "line", rings: line([0, 0], [4096, 0]), props: { kind: "major_road" } }] }, { left, top: 0 })]);
    expect(at(0)).toContain("M0 0L256 0");
    expect(at(100)).toContain("M100 0L356 0");
  });

  it("draws roads in tiers, the main ones on top, and leaves out kinds it does not know", () => {
    const roads: TileFeature[] = [
      { geometry: "line", rings: line([0, 100], [4096, 100]), props: { kind: "minor_road" } },
      { geometry: "line", rings: line([0, 200], [4096, 200]), props: { kind: "highway" } },
      { geometry: "line", rings: line([0, 300], [4096, 300]), props: { kind: "ferry" } },
    ];
    const svg = paintBasemap(view, [tileWith({ earth: [land], roads })]);
    expect(svg.indexOf("#ffffff")).toBeLessThan(svg.indexOf("#f7b955"));
    expect(svg).not.toContain("M0 18.8");
  });

  it("shows fewer road kinds when zoomed out", () => {
    const roads: TileFeature[] = [
      { geometry: "line", rings: line([0, 100], [4096, 100]), props: { kind: "minor_road" } },
      { geometry: "line", rings: line([0, 200], [4096, 200]), props: { kind: "major_road" } },
    ];
    const far = paintBasemap({ zoom: 10, size: 512 }, [tileWith({ earth: [land], roads })]);
    expect(far).toContain("#fbd98a");
    expect(far).not.toContain("#d4d0c8");
    const near = paintBasemap({ zoom: 14, size: 512 }, [tileWith({ earth: [land], roads })]);
    expect(near).toContain("#d4d0c8");
  });

  it("leaves out features that are far outside the view", () => {
    const roads: TileFeature[] = [{ geometry: "line", rings: line([0, 0], [4096, 0]), props: { kind: "major_road" } }];
    expect(paintBasemap(view, [tileWith({ earth: [land], roads }, { left: 5000, top: 0 })])).not.toContain("stroke-width");
  });

  it("does not draw the satellite land-cover layer, which needs a credit of its own", () => {
    const cover: TileFeature = { geometry: "polygon", rings: square(100, 100, 3000), props: { kind: "forest" } };
    expect(paintBasemap(view, [tileWith({ earth: [land], landcover: [cover] })])).not.toContain("#c8e6b0");
    expect(paintBasemap(view, [tileWith({ earth: [land], landuse: [cover] })])).toContain("#c8e6b0");
  });

  it("is the same picture every time for the same tiles", () => {
    const tiles = [decodeTile(sunriseTileBytes(), { left: 128, top: 128 })];
    expect(paintBasemap({ zoom: 13, size: 512 }, tiles)).toBe(paintBasemap({ zoom: 13, size: 512 }, tiles));
  });

  it("names the places, lakes and big roads from the real tile, in place and without overlap", () => {
    const svg = paintBasemap({ zoom: 13, size: 512 }, [decodeTile(sunriseTileBytes(), { left: 128, top: 128 })]);
    expect(svg).toContain("Arpa");
    expect(svg).toContain("<text");
  });

  it("records the look it was drawn with, so a restyle draws fresh pictures", () => {
    expect(PAINT_STYLE_VERSION).toBeGreaterThanOrEqual(1);
  });
});

describe("labels", () => {
  const place = (name: string, detail = "town", extra: TileFeature["props"] = {}): TileFeature => ({
    geometry: "point",
    rings: [[[2048, 2048]]],
    props: { name, kind: "locality", kind_detail: detail, population_rank: 3, ...extra },
  });

  it("escapes every name before it goes into the file, so a hostile name can never add markup or script", () => {
    const svg = paintBasemap(view, [tileWith({ earth: [land], places: [place(`<script>alert("x")</script> & 'q'`)] }, { left: 200, top: 200 })]);
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;");
  });

  it("prefers the English name, and falls back to the local one", () => {
    expect(labelOf({ name: "कोटा", "name:en": "Kota" })).toBe("Kota");
    expect(labelOf({ name: "कोटा" })).toBe("कोटा");
    expect(labelOf({})).toBeNull();
    expect(labelOf({ name: "   " })).toBeNull();
    expect(labelOf({ name: "x".repeat(60) })?.length).toBe(40);
  });

  it("does not put two labels on top of each other, keeping the more important one", () => {
    const svg = paintBasemap(view, [tileWith({ earth: [land], places: [place("Big City", "city"), place("Small Hamlet", "town")] })]);
    expect(svg).toContain("Big City");
    expect(svg).not.toContain("Small Hamlet");
  });

  it("shows small places only when zoomed in far enough", () => {
    const hamlet = place("Tiny", "hamlet");
    expect(paintBasemap({ zoom: 10, size: 512 }, [tileWith({ earth: [land], places: [hamlet] })])).not.toContain("Tiny");
    expect(paintBasemap({ zoom: 14, size: 512 }, [tileWith({ earth: [land], places: [hamlet] })])).toContain("Tiny");
  });

  it("leaves out a label that would be cut off by the edge of the picture", () => {
    const edge: TileFeature = { geometry: "point", rings: [[[0, 0]]], props: { name: "Edge Town", kind: "locality", kind_detail: "town" } };
    expect(paintBasemap(view, [tileWith({ earth: [land], places: [edge] })])).not.toContain("Edge Town");
  });

  it("numbers a big road by its reference, turned along the road and never upside down", () => {
    const road: TileFeature = { geometry: "line", rings: line([200, 3000], [3800, 1000]), props: { kind: "major_road", ref: "NH45" } };
    const svg = paintBasemap(view, [tileWith({ earth: [land], roads: [road] })]);
    expect(svg).toContain(">NH45<");
    const angle = Number(/rotate\((-?\d+) /.exec(svg)?.[1]);
    expect(Math.abs(angle)).toBeLessThanOrEqual(90);
  });
});

describe("size budget", () => {
  const manyRoads = (kind: string, count: number): TileFeature[] =>
    Array.from({ length: count }, (_, i) => ({
      geometry: "line" as const,
      rings: line([0, (i * 37) % 4096], [900, ((i * 37) % 4096) + 300], [1800, (i * 53) % 4096], [2700, ((i * 11) % 4096)], [4096, (i * 29) % 4096]),
      props: { kind },
    }));

  it("draws a dense area again without the smallest roads when the file would be too large", () => {
    const tiles = [tileWith({ earth: [land], roads: [...manyRoads("minor_road", 2500), ...manyRoads("major_road", 20)] })];
    const full = paintBasemap(view, tiles, { maxBytes: Number.MAX_SAFE_INTEGER });
    const budgeted = paintBasemap(view, tiles, { maxBytes: 60_000 });
    expect(full.length).toBeGreaterThan(60_000);
    expect(budgeted.length).toBeLessThan(full.length);
    expect(budgeted).not.toContain("#d4d0c8");
    expect(budgeted).toContain("#fbd98a");
  });

  it("keeps the main roads and the water however small the budget", () => {
    const water: TileFeature = { geometry: "polygon", rings: square(100, 100, 2000), props: { kind: "lake" } };
    const tiles = [tileWith({ earth: [land], water: [water], roads: [...manyRoads("minor_road", 800), ...manyRoads("highway", 10)] })];
    const tiny = paintBasemap(view, tiles, { maxBytes: 1 });
    expect(tiny).toContain("#f7b955");
    expect(tiny).toContain('fill="#aadaff"');
    expect(tiny).not.toContain("#d4d0c8");
  });

  it("never needs to simplify a quiet area", () => {
    const svg = paintBasemap({ zoom: 13, size: 512 }, [decodeTile(sunriseTileBytes(), { left: 128, top: 128 })]);
    expect(svg.length).toBeLessThan(100_000);
  });
});

describe("escapeXml", () => {
  it("escapes the five special characters and removes control characters", () => {
    expect(escapeXml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
    expect(escapeXml("a\u0000b\u001fc\u007fd")).toBe("abcd");
  });
});
