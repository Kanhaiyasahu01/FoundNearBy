import { RADIUS_PRESETS_M } from "@/server/local-intel/config/scan-settings";
import {
  buildGrid,
  formatDistance,
  gridStepM,
  haversineM,
  isValidGridSize,
  kmToMetres,
  metresToKm,
  metresToMiles,
  milesToMetres,
  type GridBounds,
} from "@/server/local-intel/core/geo";
import { LocalIntelCoreError } from "@/server/local-intel/core/errors";
import { MARKETS, MARKET_IN, MARKET_US } from "@tests/helpers/local-intel-fake/fixtures";

const CITY_RADIUS_M = RADIUS_PRESETS_M.city;

describe("haversineM", () => {
  it("measures Delhi to Mumbai at about 1,150 km", () => {
    const d = haversineM(MARKET_IN.center, { lat: 19.076, lng: 72.8777 });
    expect(d).toBeGreaterThan(1_130_000);
    expect(d).toBeLessThan(1_170_000);
  });

  it("is zero for the same point and symmetric", () => {
    expect(haversineM(MARKET_US.center, MARKET_US.center)).toBe(0);
    const a = haversineM(MARKET_IN.center, MARKET_US.center);
    expect(haversineM(MARKET_US.center, MARKET_IN.center)).toBeCloseTo(a, 6);
  });
});

describe.each(MARKETS)("buildGrid in $country", (market) => {
  const grid = buildGrid({ center: market.center, size: 13, radiusM: CITY_RADIUS_M });

  it("makes size x size points, row-major, north row first", () => {
    expect(grid).toHaveLength(169);
    expect(grid[0]).toMatchObject({ row: 0, col: 0 });
    expect(grid[168]).toMatchObject({ row: 12, col: 12 });
    expect(grid[0].lat).toBeGreaterThan(grid[168].lat);
    expect(grid[0].lng).toBeLessThan(grid[168].lng);
  });

  it("puts the centre point on the centre", () => {
    const centre = grid[6 * 13 + 6];
    expect(centre.lat).toBeCloseTo(market.center.lat, 9);
    expect(centre.lng).toBeCloseTo(market.center.lng, 9);
  });

  it("reaches the radius at the middle of each edge, within half a percent", () => {
    for (const edge of [grid[6], grid[12 * 13 + 6], grid[6 * 13], grid[6 * 13 + 12]]) {
      const d = haversineM(market.center, edge);
      expect(Math.abs(d - CITY_RADIUS_M) / CITY_RADIUS_M).toBeLessThan(0.005);
    }
  });

  it("spaces neighbours about one step apart", () => {
    const step = gridStepM(13, CITY_RADIUS_M);
    expect(Math.abs(haversineM(grid[0], grid[1]) - step) / step).toBeLessThan(0.01);
    expect(Math.abs(haversineM(grid[0], grid[13]) - step) / step).toBeLessThan(0.01);
  });

  it("is symmetric north and south of the centre", () => {
    expect(market.center.lat - grid[12 * 13].lat).toBeCloseTo(grid[0].lat - market.center.lat, 9);
  });
});

describe("buildGrid edge cases", () => {
  it("works in the southern hemisphere", () => {
    const grid = buildGrid({ center: { lat: -33.8688, lng: 151.2093 }, size: 5, radiusM: 2_000 });
    expect(grid[0].lat).toBeGreaterThan(grid[24].lat);
    expect(grid[0].lat).toBeLessThan(-33.8688 + 0.1);
  });

  it("wraps longitudes across the date line instead of leaving the valid range", () => {
    const center = { lat: -17.7, lng: 179.99 };
    const grid = buildGrid({ center, size: 5, radiusM: 5_000 });
    expect(grid.every((p) => p.lng >= -180 && p.lng < 180)).toBe(true);
    expect(grid.some((p) => p.lng < 0)).toBe(true);
    const eastEdge = grid[2 * 5 + 4];
    expect(haversineM(center, eastEdge)).toBeGreaterThan(4_900);
    expect(haversineM(center, eastEdge)).toBeLessThan(5_100);
  });

  it.each([4, 1, 2, 15, 3.5, Number.NaN])("refuses grid size %s", (size) => {
    expect(() => buildGrid({ center: MARKET_IN.center, size, radiusM: 1_000 })).toThrow(LocalIntelCoreError);
  });

  it.each([50, 60_000, Number.NaN, Number.POSITIVE_INFINITY])("refuses radius %s", (radiusM) => {
    expect(() => buildGrid({ center: MARKET_IN.center, size: 3, radiusM })).toThrow(LocalIntelCoreError);
  });

  it.each([
    { lat: 86, lng: 0 },
    { lat: -86, lng: 0 },
    { lat: 0, lng: 181 },
    { lat: Number.NaN, lng: 0 },
  ])("refuses centre %j", (center) => {
    expect(() => buildGrid({ center, size: 3, radiusM: 1_000 })).toThrow(LocalIntelCoreError);
  });

  it("honours tighter bounds passed in by a plan", () => {
    const tight: GridBounds = { minGridSize: 3, maxGridSize: 7, minRadiusM: 100, maxRadiusM: 10_000 };
    expect(() => buildGrid({ center: MARKET_IN.center, size: 9, radiusM: 1_000 }, tight)).toThrow(LocalIntelCoreError);
    expect(() => buildGrid({ center: MARKET_IN.center, size: 7, radiusM: 20_000 }, tight)).toThrow(LocalIntelCoreError);
    expect(buildGrid({ center: MARKET_IN.center, size: 7, radiusM: 1_000 }, tight)).toHaveLength(49);
  });
});

describe("isValidGridSize", () => {
  it("accepts odd sizes from 3 to the ceiling only", () => {
    expect([3, 5, 7, 9, 11, 13].every((s) => isValidGridSize(s))).toBe(true);
    expect([0, 1, 2, 4, 12, 14, 15].some((s) => isValidGridSize(s))).toBe(false);
  });
});

describe("distances in kilometres and miles", () => {
  it("converts both ways", () => {
    expect(kmToMetres(5)).toBe(5_000);
    expect(milesToMetres(3)).toBeCloseTo(4_828.032, 6);
    expect(metresToKm(5_000)).toBe(5);
    expect(metresToMiles(milesToMetres(3))).toBeCloseTo(3, 9);
  });

  it("formats the radius presets in the user's unit (India in km, the US in miles)", () => {
    expect(formatDistance(RADIUS_PRESETS_M.dense_city, MARKET_IN.unit)).toBe("1 km");
    expect(formatDistance(RADIUS_PRESETS_M.city, MARKET_IN.unit)).toBe("5 km");
    expect(formatDistance(RADIUS_PRESETS_M.rural, MARKET_IN.unit)).toBe("15 km");
    expect(formatDistance(RADIUS_PRESETS_M.dense_city, MARKET_US.unit)).toBe("0.6 mi");
    expect(formatDistance(RADIUS_PRESETS_M.city, MARKET_US.unit)).toBe("3.1 mi");
    expect(formatDistance(RADIUS_PRESETS_M.rural, MARKET_US.unit)).toBe("9.3 mi");
    expect(formatDistance(50_000, "mi")).toBe("31 mi");
  });
});
