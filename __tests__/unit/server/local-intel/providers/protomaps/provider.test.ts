import { buildGrid } from "@/server/local-intel/core/geo";
import { fitHeatMapView } from "@/server/local-intel/core/map-view";
import { LocalIntelRetryableError } from "@/server/local-intel/ports/errors";
import { PAINT_STYLE_VERSION } from "@/server/local-intel/providers/protomaps/paint";
import { createProtomapsBasemap, pmtilesTileSource, type TileSource } from "@/server/local-intel/providers/protomaps/provider";
import { MARKET_IN } from "@tests/helpers/local-intel-fake/fixtures";
import { sunriseTileBytes } from "@tests/helpers/local-intel-fake/tile-fixture";

const view = fitHeatMapView(buildGrid({ center: MARKET_IN.center, size: 5, radiusM: 5_000 }));

describe("createProtomapsBasemap", () => {
  it("reads every tile the view needs, once, and draws one picture with the credit", async () => {
    const asked: string[] = [];
    const source: TileSource = {
      async getTile(z, x, y) {
        asked.push(`${z}/${x}/${y}`);
        return sunriseTileBytes();
      },
    };
    const result = await createProtomapsBasemap({ source }).render(view);
    expect(asked).toHaveLength(view.tiles.length);
    expect(new Set(asked).size).toBe(asked.length);
    expect(result.svg.startsWith("<svg ")).toBe(true);
    expect(result.attribution).toBe("© OpenStreetMap");
    expect(result.attributionUrl).toBe("https://www.openstreetmap.org/copyright");
  });

  it("reads no more than six tiles at a time", async () => {
    let inFlight = 0;
    let peak = 0;
    const source: TileSource = {
      async getTile() {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight -= 1;
        return null;
      },
    };
    await createProtomapsBasemap({ source }).render(view);
    expect(peak).toBeLessThanOrEqual(6);
  });

  it("treats a tile the map does not have (open sea) as empty ground, and still draws", async () => {
    const result = await createProtomapsBasemap({ source: { getTile: async () => null } }).render(view);
    expect(result.svg).toContain("<rect");
  });

  it("raises a retryable error when the map data cannot be read, and never returns a half-drawn picture", async () => {
    const source: TileSource = {
      async getTile(_z, x) {
        if (x % 2 === 0) throw new Error("connection reset https://secret.example/key=abc");
        return sunriseTileBytes();
      },
    };
    const run = createProtomapsBasemap({ source }).render(view);
    await expect(run).rejects.toBeInstanceOf(LocalIntelRetryableError);
    await expect(run).rejects.not.toThrow(/secret|key=abc/);
  });

  it("raises a retryable error for bytes that are not a map tile, instead of drawing garbage", async () => {
    const source: TileSource = { getTile: async () => new Uint8Array([255, 255, 255, 255, 255]) };
    await expect(createProtomapsBasemap({ source }).render(view)).rejects.toBeInstanceOf(LocalIntelRetryableError);
  });

  it("passes the caller's abort signal to the source", async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const source: TileSource = {
      async getTile(_z, _x, _y, signal) {
        signals.push(signal);
        return null;
      },
    };
    const controller = new AbortController();
    await createProtomapsBasemap({ source }).render(view, controller.signal);
    expect(signals.every((s) => s === controller.signal)).toBe(true);
  });

  it("reports the look it draws with", () => {
    expect(createProtomapsBasemap({ source: { getTile: async () => null } }).styleVersion).toBe(PAINT_STYLE_VERSION);
  });
});

describe("pmtilesTileSource", () => {
  it("returns a tile's bytes, and null when the file has no tile there", async () => {
    const bytes = sunriseTileBytes();
    const archive = { getZxy: jest.fn(async (z: number) => (z === 13 ? { data: bytes.buffer as ArrayBuffer } : undefined)) };
    const source = pmtilesTileSource(archive);
    expect((await source.getTile(13, 1, 1))?.byteLength).toBe(bytes.byteLength);
    expect(await source.getTile(2, 1, 1)).toBeNull();
    expect(archive.getZxy).toHaveBeenCalledWith(13, 1, 1, undefined);
  });
});
