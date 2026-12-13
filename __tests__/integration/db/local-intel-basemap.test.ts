import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { PermanentJobError } from "@/server/jobs/types";
import { basemapKey } from "@/server/local-intel/core/map-view";
import { LocalIntelRetryableError } from "@/server/local-intel/ports/errors";
import { getBasemap, listBasemapCredits, putBasemap } from "@/server/local-intel/store/basemaps";
import { drawBasemap, viewOfArea, type MapArea } from "@/server/local-intel-app/basemap";
import { LOCAL_INTEL_BASEMAP_JOB, enqueueBasemap, handleLocalIntelBasemap } from "@/server/local-intel-app/basemap-job";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { MARKET_IN } from "@tests/helpers/local-intel-fake/fixtures";

const mockRuntime: { current: unknown } = { current: null };
jest.mock("@/server/local-intel-app/runtime", () => ({
  LOCAL_INTEL_APP_REF: "foundnearby",
  getLocalIntelRuntime: () => mockRuntime.current,
}));

/** Stored base map pictures (real Postgres): filed by app and key, written once, listed without loading them. */
const APP = "foundnearby";
const OTHER_APP = "another-app";
const made: string[] = [];

function keyFor(): string {
  const key = `v9-z13-s512-x${Math.floor(Math.random() * 1e6)}.00-y${Math.floor(Math.random() * 1e6)}.00-${randomUUID().slice(0, 4)}`;
  made.push(key);
  return key;
}

const picture = (key: string, svg = "<svg>one</svg>") => ({ key, svg, attribution: "© OpenStreetMap", attributionUrl: "https://www.openstreetmap.org/copyright" });

describeWithTestDatabase("stored base map pictures (real Postgres)", () => {
  afterAll(async () => {
    await prisma.localIntelBasemap.deleteMany({ where: { key: { in: made } } });
  });

  it("stores a picture and reads it back with its credit", async () => {
    const key = keyFor();
    await putBasemap(prisma, APP, picture(key));
    expect(await getBasemap(prisma, APP, key)).toEqual(picture(key));
  });

  it("returns nothing for a picture that was never drawn", async () => {
    expect(await getBasemap(prisma, APP, keyFor())).toBeNull();
  });

  it("keeps the first picture when the same key is stored twice, even at the same moment", async () => {
    const key = keyFor();
    await Promise.all([putBasemap(prisma, APP, picture(key, "<svg>first</svg>")), putBasemap(prisma, APP, picture(key, "<svg>second</svg>"))]);
    await putBasemap(prisma, APP, picture(key, "<svg>third</svg>"));
    const stored = await getBasemap(prisma, APP, key);
    expect(["<svg>first</svg>", "<svg>second</svg>"]).toContain(stored?.svg);
    expect(await prisma.localIntelBasemap.count({ where: { appRef: APP, key } })).toBe(1);
  });

  it("never lets one app see another app's picture", async () => {
    const key = keyFor();
    await putBasemap(prisma, APP, picture(key));
    expect(await getBasemap(prisma, OTHER_APP, key)).toBeNull();
    expect((await listBasemapCredits(prisma, OTHER_APP, [key])).size).toBe(0);
    await putBasemap(prisma, OTHER_APP, picture(key, "<svg>theirs</svg>"));
    expect((await getBasemap(prisma, APP, key))?.svg).toBe("<svg>one</svg>");
    await prisma.localIntelBasemap.deleteMany({ where: { appRef: OTHER_APP, key } });
  });

  it("says which keys have a picture, with their credits, in one query that does not load the pictures", async () => {
    const [a, b, c] = [keyFor(), keyFor(), keyFor()];
    await putBasemap(prisma, APP, picture(a));
    await putBasemap(prisma, APP, picture(c));
    const credits = await listBasemapCredits(prisma, APP, [a, b, c, a]);
    expect([...credits.keys()].sort()).toEqual([a, c].sort());
    expect(credits.get(a)).toEqual({ attribution: "© OpenStreetMap", attributionUrl: "https://www.openstreetmap.org/copyright" });
    expect(Object.keys(credits.get(a) ?? {})).not.toContain("svg");
    expect((await listBasemapCredits(prisma, APP, [])).size).toBe(0);
  });
});

describeWithTestDatabase("drawing and queueing base map pictures (real Postgres, fake map source)", () => {
  /** An area no other test uses, so its key is its own. */
  const area = (n: number): MapArea => ({ lat: MARKET_IN.center.lat + n * 0.0137, lng: MARKET_IN.center.lng + n * 0.0071, gridSize: 5, radiusM: 3_000 + n });
  const keyOf = (a: MapArea) => basemapKey(viewOfArea(a), 1);
  const drawn: string[] = [];
  const render = jest.fn();
  const useBasemap = (impl: () => Promise<unknown>) => {
    render.mockReset();
    render.mockImplementation(impl);
    mockRuntime.current = { basemap: { styleVersion: 1, render } };
  };
  const picture = async () => ({ svg: "<svg>drawn</svg>", attribution: "© OpenStreetMap", attributionUrl: "https://www.openstreetmap.org/copyright" });

  afterAll(async () => {
    await prisma.localIntelBasemap.deleteMany({ where: { key: { in: drawn } } });
    await prisma.job.deleteMany({ where: { type: LOCAL_INTEL_BASEMAP_JOB, idempotencyKey: { startsWith: "li-basemap:v1-z" }, payload: { path: ["gridSize"], equals: 5 } } });
  });

  it("draws the picture for the area's own view and stores it under its key", async () => {
    useBasemap(picture);
    const a = area(1);
    const key = await drawBasemap(a);
    expect(key).toBe(keyOf(a));
    drawn.push(key as string);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[0][0]).toMatchObject({ zoom: viewOfArea(a).zoom, size: 512 });
    expect(await getBasemap(prisma, "foundnearby", key as string)).toMatchObject({ svg: "<svg>drawn</svg>", attribution: "© OpenStreetMap" });
  });

  it("does nothing, and says so, when no map data is set up", async () => {
    mockRuntime.current = { basemap: null };
    expect(await drawBasemap(area(2))).toBeNull();
    mockRuntime.current = null;
    expect(await drawBasemap(area(2))).toBeNull();
  });

  it("stores nothing and lets the job retry when the map data cannot be reached", async () => {
    useBasemap(async () => {
      throw new LocalIntelRetryableError("the map data could not be read");
    });
    const a = area(3);
    await expect(drawBasemap(a)).rejects.toBeInstanceOf(LocalIntelRetryableError);
    expect(await getBasemap(prisma, "foundnearby", keyOf(a))).toBeNull();
  });

  it("gives the source a time limit, so a slow map file can never hold a worker", async () => {
    useBasemap(picture);
    drawn.push((await drawBasemap(area(4))) as string);
    expect(render.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
  });

  it("runs from a job payload, and refuses a payload that is not an area", async () => {
    useBasemap(picture);
    const a = area(5);
    await handleLocalIntelBasemap({ lat: a.lat, lng: a.lng, gridSize: a.gridSize, radiusM: a.radiusM });
    drawn.push(keyOf(a));
    expect(await getBasemap(prisma, "foundnearby", keyOf(a))).not.toBeNull();
    for (const bad of [null, {}, { lat: 91, lng: 0, gridSize: 5, radiusM: 1000 }, { lat: 0, lng: 0, gridSize: 2, radiusM: 1000 }, { lat: 0, lng: 0, gridSize: 5, radiusM: 50 }, { lat: "x", lng: 0, gridSize: 5, radiusM: 1000 }]) {
      await expect(handleLocalIntelBasemap(bad)).rejects.toBeInstanceOf(PermanentJobError);
    }
  });

  it("is safe to run the same job twice: one picture, no change the second time", async () => {
    useBasemap(picture);
    const a = area(6);
    await handleLocalIntelBasemap(a);
    await handleLocalIntelBasemap(a);
    drawn.push(keyOf(a));
    expect(await prisma.localIntelBasemap.count({ where: { appRef: "foundnearby", key: keyOf(a) } })).toBe(1);
  });

  it("queues one job per picture per hour, however many times a page asks, and again in a later hour", async () => {
    useBasemap(picture);
    const a = area(7);
    const at = new Date("2026-12-01T10:15:00Z");
    await Promise.all([enqueueBasemap(a, at), enqueueBasemap(a, at), enqueueBasemap(a, new Date(at.getTime() + 20 * 60_000))]);
    const rows = () => prisma.job.count({ where: { type: LOCAL_INTEL_BASEMAP_JOB, idempotencyKey: { startsWith: `li-basemap:${keyOf(a)}:` } } });
    expect(await rows()).toBe(1);
    await enqueueBasemap(a, new Date(at.getTime() + 61 * 60_000));
    expect(await rows()).toBe(2);
    await prisma.job.deleteMany({ where: { type: LOCAL_INTEL_BASEMAP_JOB, idempotencyKey: { startsWith: `li-basemap:${keyOf(a)}:` } } });
  });

  it("queues nothing when no map data is set up", async () => {
    mockRuntime.current = { basemap: null };
    const a = area(8);
    await enqueueBasemap(a, new Date("2026-12-01T10:15:00Z"));
    expect(await prisma.job.count({ where: { type: LOCAL_INTEL_BASEMAP_JOB, idempotencyKey: { startsWith: `li-basemap:v1-z${viewOfArea(a).zoom}-` }, payload: { path: ["radiusM"], equals: a.radiusM } } })).toBe(0);
  });
});
