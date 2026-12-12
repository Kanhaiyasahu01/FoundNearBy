import { decodeTile } from "@/server/local-intel/providers/protomaps/decode";
import { sunriseTileBytes } from "@tests/helpers/local-intel-fake/tile-fixture";

describe("decodeTile (a real tile near Sunrise Medical Store)", () => {
  const decoded = decodeTile(sunriseTileBytes(), { left: 12, top: 34 });

  it("keeps where the tile is placed and its coordinate extent", () => {
    expect(decoded).toMatchObject({ left: 12, top: 34, extent: 4096 });
  });

  it("reads the layers the painter uses and leaves the rest out", () => {
    expect(Object.keys(decoded.layers).sort()).toEqual(["earth", "landuse", "roads", "water"]);
    expect(decoded.layers.pois).toBeUndefined();
    expect(decoded.layers.buildings).toBeUndefined();
  });

  it("tells polygons, lines and points apart", () => {
    expect(decoded.layers.earth[0].geometry).toBe("polygon");
    expect(decoded.layers.roads.every((f) => f.geometry === "line")).toBe(true);
    expect(decoded.layers.water.some((f) => f.geometry === "point")).toBe(true);
    expect(decoded.layers.water.some((f) => f.geometry === "polygon" || f.geometry === "line")).toBe(true);
  });

  it("keeps the properties the painter reads, and names", () => {
    expect(decoded.layers.roads.map((f) => f.props.kind)).toContain("major_road");
    expect(decoded.layers.water.some((f) => f.props.name === "Arpa")).toBe(true);
  });

  it("keeps only the properties it needs, so a decoded tile stays small", () => {
    const keys = new Set(Object.values(decoded.layers).flat().flatMap((f) => Object.keys(f.props)));
    const allowed = new Set(["kind", "kind_detail", "name", "name:en", "ref", "min_zoom", "population_rank"]);
    for (const key of keys) expect(allowed.has(key)).toBe(true);
  });

  it("gives every point of a ring as a pair of tile units inside or near the tile", () => {
    for (const feature of decoded.layers.roads) {
      for (const ring of feature.rings) {
        for (const [x, y] of ring) {
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
          expect(x).toBeGreaterThan(-1024);
          expect(x).toBeLessThan(4096 + 1024);
          expect(y).toBeGreaterThan(-1024);
          expect(y).toBeLessThan(4096 + 1024);
        }
      }
    }
  });

  it("rejects bytes that are not a map tile instead of drawing garbage", () => {
    expect(() => decodeTile(new Uint8Array([255, 255, 255, 255, 255]), { left: 0, top: 0 })).toThrow();
  });
});
