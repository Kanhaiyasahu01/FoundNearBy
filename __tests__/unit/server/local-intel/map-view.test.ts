import { buildGrid } from "@/server/local-intel/core/geo";
import {
  BASEMAP_KEY_PATTERN,
  HEAT_MAP_VIEW,
  TILE_SIZE,
  basemapKey,
  fitHeatMapView,
  fitMapView,
  metersPerPixel,
  pinPosition,
  pixelDistance,
  scaleBar,
  tileUrl,
  worldPixel,
} from "@/server/local-intel/core/map-view";
import { MARKETS, MARKET_IN } from "@tests/helpers/local-intel-fake/fixtures";

const tileOf = (lat: number, lng: number, zoom: number) => {
  const p = worldPixel({ lat, lng }, zoom);
  return { x: Math.floor(p.x / TILE_SIZE), y: Math.floor(p.y / TILE_SIZE) };
};

describe("worldPixel (Web Mercator)", () => {
  it("puts 0, 0 at the middle of the world", () => {
    expect(worldPixel({ lat: 0, lng: 0 }, 1)).toEqual({ x: 256, y: 256 });
    expect(worldPixel({ lat: 0, lng: 0 }, 0)).toEqual({ x: 128, y: 128 });
  });

  it("puts the north-west and south-east corners of the world at the corners", () => {
    const nw = worldPixel({ lat: 85.0511287798, lng: -180 }, 2);
    expect(nw.x).toBeCloseTo(0, 6);
    expect(nw.y).toBeCloseTo(0, 3);
    const se = worldPixel({ lat: -85.0511287798, lng: 180 }, 2);
    expect(se.x).toBeCloseTo(1024, 6);
    expect(se.y).toBeCloseTo(1024, 3);
  });

  it("finds the same tiles the map servers use (London at zoom 10, and the Sunrise listing at zoom 12 which was fetched for real)", () => {
    expect(tileOf(51.5074, -0.1278, 10)).toEqual({ x: 511, y: 340 });
    expect(tileOf(22.285, 82.079, 12)).toEqual({ x: 2981, y: 1787 });
  });

  it("holds an out-of-range latitude inside the projection instead of returning infinity", () => {
    expect(Number.isFinite(worldPixel({ lat: 90, lng: 0 }, 3).y)).toBe(true);
    expect(Number.isFinite(worldPixel({ lat: -90, lng: 0 }, 3).y)).toBe(true);
  });
});

describe.each(MARKETS)("fitMapView in $country", (market) => {
  const grid = buildGrid({ center: market.center, size: 5, radiusM: 5_000 });
  const view = fitMapView(grid, { size: 512 });

  it("fits every point inside the view with a margin", () => {
    for (const p of grid) {
      const pos = pinPosition(view, p);
      expect(pos.leftPct).toBeGreaterThan(5);
      expect(pos.leftPct).toBeLessThan(95);
      expect(pos.topPct).toBeGreaterThan(5);
      expect(pos.topPct).toBeLessThan(95);
    }
  });

  it("puts the middle of the grid at the middle of the view", () => {
    const centre = pinPosition(view, market.center);
    expect(centre.leftPct).toBeCloseTo(50, 0);
    expect(centre.topPct).toBeCloseTo(50, 0);
  });

  it("keeps north at the top and west at the left", () => {
    const nw = pinPosition(view, grid[0]);
    const se = pinPosition(view, grid[grid.length - 1]);
    expect(nw.leftPct).toBeLessThan(se.leftPct);
    expect(nw.topPct).toBeLessThan(se.topPct);
  });

  it("uses the largest zoom that still fits, and covers the whole view with tiles", () => {
    expect(view.zoom).toBeGreaterThan(8);
    const wider = fitMapView(buildGrid({ center: market.center, size: 5, radiusM: 5_000 }), { size: 512, padding: 0.05 });
    expect(wider.zoom).toBeGreaterThanOrEqual(view.zoom);
    expect(view.tiles.length).toBeGreaterThanOrEqual(4);
    expect(view.tiles.length).toBeLessThanOrEqual(9);
    const left = Math.min(...view.tiles.map((t) => t.left));
    const top = Math.min(...view.tiles.map((t) => t.top));
    const right = Math.max(...view.tiles.map((t) => t.left + TILE_SIZE));
    const bottom = Math.max(...view.tiles.map((t) => t.top + TILE_SIZE));
    expect(left).toBeLessThanOrEqual(0);
    expect(top).toBeLessThanOrEqual(0);
    expect(right).toBeGreaterThanOrEqual(512);
    expect(bottom).toBeGreaterThanOrEqual(512);
  });
});

describe("fitMapView edge cases", () => {
  it("zooms in more for a small area than a large one", () => {
    const small = fitMapView(buildGrid({ center: MARKET_IN.center, size: 3, radiusM: 1_000 }), { size: 512 });
    const large = fitMapView(buildGrid({ center: MARKET_IN.center, size: 3, radiusM: 15_000 }), { size: 512 });
    expect(small.zoom).toBeGreaterThan(large.zoom);
  });

  it("never zooms past the provider's maximum", () => {
    expect(fitMapView([MARKET_IN.center], { size: 512, maxZoom: 14 }).zoom).toBe(14);
    expect(fitMapView([MARKET_IN.center], { size: 512 }).zoom).toBe(18);
  });

  it("keeps a grid that crosses the date line together, with wrapped tile columns", () => {
    const grid = buildGrid({ center: { lat: -17.7, lng: 179.99 }, size: 5, radiusM: 5_000 });
    expect(grid.some((p) => p.lng < 0)).toBe(true);
    const view = fitMapView(grid, { size: 512 });
    for (const p of grid) {
      const pos = pinPosition(view, p);
      expect(pos.leftPct).toBeGreaterThan(5);
      expect(pos.leftPct).toBeLessThan(95);
    }
    const columns = new Set(view.tiles.map((t) => t.x));
    expect(Math.min(...columns)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...columns)).toBeLessThan(2 ** view.zoom);
  });

  it("leaves out tiles that would be above or below the map", () => {
    const view = fitMapView([{ lat: 84.9, lng: 0 }], { size: 512, maxZoom: 6 });
    for (const t of view.tiles) {
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeLessThan(2 ** view.zoom);
    }
  });

  it("refuses an empty list of points", () => {
    expect(() => fitMapView([], { size: 512 })).toThrow(RangeError);
  });
});

describe("pixelDistance and tileUrl", () => {
  it("measures the gap between neighbouring pins in pixels", () => {
    const grid = buildGrid({ center: MARKET_IN.center, size: 5, radiusM: 5_000 });
    const view = fitMapView(grid, { size: 512 });
    const gap = pixelDistance(view, grid[0], grid[1]);
    expect(gap).toBeGreaterThan(30);
    expect(gap).toBeLessThan(120);
  });

  it("fills a tile address template", () => {
    expect(tileUrl("https://tiles.example/{z}/{x}/{y}.png", { z: 12, x: 2981, y: 1787 })).toBe("https://tiles.example/12/2981/1787.png");
  });
});

describe("the heat map's one view definition", () => {
  const grid = buildGrid({ center: MARKET_IN.center, size: 5, radiusM: 5_000 });

  it("is 512 pixels at no more than zoom 15, the most detailed level the open map data has", () => {
    expect(HEAT_MAP_VIEW).toEqual({ size: 512, maxZoom: 15 });
    const tiny = buildGrid({ center: MARKET_IN.center, size: 3, radiusM: 100 });
    expect(fitHeatMapView(tiny).zoom).toBe(15);
  });

  it("gives the same view as fitting the grid with those numbers, so pins and a background drawn for it always line up", () => {
    expect(fitHeatMapView(grid)).toEqual(fitMapView(grid, { size: 512, maxZoom: 15 }));
  });
});

describe("basemapKey", () => {
  const view = fitHeatMapView(buildGrid({ center: MARKET_IN.center, size: 5, radiusM: 5_000 }));

  it("is the same for the same grid, and different for a different grid, size, zoom or look", () => {
    const again = fitHeatMapView(buildGrid({ center: MARKET_IN.center, size: 5, radiusM: 5_000 }));
    expect(basemapKey(view, 1)).toBe(basemapKey(again, 1));
    expect(basemapKey(view, 2)).not.toBe(basemapKey(view, 1));
    const wider = fitHeatMapView(buildGrid({ center: MARKET_IN.center, size: 5, radiusM: 9_000 }));
    expect(basemapKey(wider, 1)).not.toBe(basemapKey(view, 1));
    const elsewhere = fitHeatMapView(buildGrid({ center: { lat: MARKET_IN.center.lat + 0.2, lng: MARKET_IN.center.lng }, size: 5, radiusM: 5_000 }));
    expect(basemapKey(elsewhere, 1)).not.toBe(basemapKey(view, 1));
  });

  it("always has the shape the route accepts, for both markets", () => {
    for (const market of MARKETS) {
      const v = fitHeatMapView(buildGrid({ center: market.center, size: 7, radiusM: 3_000 }));
      expect(basemapKey(v, 1)).toMatch(BASEMAP_KEY_PATTERN);
    }
  });

  it("refuses anything that is not a key, including paths and injection attempts", () => {
    for (const bad of ["", "../../etc/passwd", "v1-z13-s512-x1.00-y2.00/..", "v1-z13-s512-x1.00-y2.00' OR 1=1", "V1-z13", "v1-z13-s512-x1-y2", "v1-z13-s512-x1.00-y2.00\n"]) {
      expect(BASEMAP_KEY_PATTERN.test(bad)).toBe(false);
    }
    expect(BASEMAP_KEY_PATTERN.test("v1-z13-s512-x-12.50-y3000.25")).toBe(true);
  });
});

describe("metersPerPixel", () => {
  it("is the well-known 156543 metres per pixel at zoom 0 on the equator, halving each zoom", () => {
    expect(metersPerPixel(0, 0)).toBeCloseTo(156_543.03, 1);
    expect(metersPerPixel(1, 0)).toBeCloseTo(78_271.52, 1);
  });

  it("shrinks away from the equator", () => {
    expect(metersPerPixel(10, 60)).toBeCloseTo(metersPerPixel(10, 0) / 2, 1);
  });

  it("holds an out-of-range latitude inside the projection", () => {
    expect(Number.isFinite(metersPerPixel(5, 120))).toBe(true);
  });
});

describe("scaleBar", () => {
  it.each(MARKETS.map((m) => [m.country, m.center] as const))("gives a round length that fits inside the view in %s", (_country, center) => {
    const grid = buildGrid({ center, size: 5, radiusM: 5_000 });
    const view = fitMapView(grid, { size: 512 });
    const bar = scaleBar(view, center.lat);
    expect(bar.widthPct).toBeGreaterThan(0);
    expect(bar.widthPct).toBeLessThanOrEqual(30 + 1e-9);
    expect(String(bar.meters)).toMatch(/^[125]0*$/);
  });

  it("labels short distances in metres and long ones in kilometres", () => {
    const view = fitMapView([{ lat: 22.285, lng: 82.079 }], { size: 512, maxZoom: 16 });
    expect(scaleBar(view, 22.285).label).toMatch(/^\d+ m$/);
    const wide = fitMapView([{ lat: 22.0, lng: 82.0 }, { lat: 22.4, lng: 82.4 }], { size: 512 });
    expect(scaleBar(wide, 22.2).label).toMatch(/^\d+ km$/);
  });

  it("agrees with the grid: a 5 x 5 grid of 5 km radius is about 10 km across", () => {
    const grid = buildGrid({ center: MARKET_IN.center, size: 5, radiusM: 5_000 });
    const view = fitMapView(grid, { size: 512 });
    const bar = scaleBar(view, MARKET_IN.center.lat);
    const barPx = (bar.widthPct / 100) * view.size;
    expect(barPx * metersPerPixel(view.zoom, MARKET_IN.center.lat)).toBeCloseTo(bar.meters, 6);
    expect(bar.meters).toBeLessThanOrEqual(10_000);
  });
});
