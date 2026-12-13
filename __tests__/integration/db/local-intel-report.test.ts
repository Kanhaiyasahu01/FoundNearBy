import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { DEFAULT_SPEND_CAPS } from "@/server/local-intel/config/caps";
import { STANDARD_DEFAULT_LIMITS } from "@/server/local-intel/config/limits";
import { RUN_KIND_GRID } from "@/server/local-intel/config/scan-settings";
import { getLocalDataProvider } from "@/server/local-intel/factory";
import { deleteSubjectData, upsertSubject, type SubjectRecord } from "@/server/local-intel/store/subjects";
import { basemapKey } from "@/server/local-intel/core/map-view";
import { putBasemap } from "@/server/local-intel/store/basemaps";
import { areaOfRun, viewOfArea } from "@/server/local-intel-app/basemap";
import { queueMissingBasemaps } from "@/server/local-intel-app/basemap-later";
import { loadFirstScanAt, loadMapsReport, REPORT_KEYWORDS_SHOWN } from "@/server/local-intel-app/report";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { SANDBOX_ENV } from "@tests/helpers/local-intel-fake/env";
import { mapsReplica } from "@tests/helpers/local-intel-fake/dataforseo-replica";
import { MARKET_IN } from "@tests/helpers/local-intel-fake/fixtures";

/**
 * The maps part of the monthly report: which scans it picks for each keyword. The database is real; the scans are written
 * directly so their dates and statuses are exact.
 */
const mockRuntime: { current: unknown } = { current: null };
jest.mock("@/server/local-intel-app/runtime", () => ({
  LOCAL_INTEL_APP_REF: "foundnearby",
  getLocalIntelRuntime: () => mockRuntime.current,
}));
// Drawing a missing picture is queued after the page is sent, which needs a real request; here it is only recorded.
jest.mock("@/server/local-intel-app/basemap-later", () => ({ queueMissingBasemaps: jest.fn() }));

const APP = "foundnearby";
const created: string[] = [];
const END_OF_MONTH = new Date("2026-11-01T00:00:00Z");

function useRuntime(over: Record<string, unknown> = {}) {
  const provider = getLocalDataProvider(SANDBOX_ENV, { transport: mapsReplica({ pricePerTask: 0 }).transport, sleep: async () => undefined, random: () => 0 });
  mockRuntime.current = { provider, caps: DEFAULT_SPEND_CAPS, liveGuard: null, limits: STANDARD_DEFAULT_LIMITS, basemap: null, ...over };
}

function subjectFor(subjectRef: string, keywords: string[]): SubjectRecord {
  return {
    appRef: APP,
    subjectRef,
    placeId: "ChIJreportplace0001",
    lat: MARKET_IN.center.lat,
    lng: MARKET_IN.center.lng,
    countryIso: "IN",
    languageCode: "en",
    keywords,
    gridSize: 3,
    radiusM: 2_000,
  };
}

async function seedSubject(keywords: string[]): Promise<string> {
  const subjectRef = `report_${randomUUID()}`;
  created.push(subjectRef);
  await upsertSubject(prisma, subjectFor(subjectRef, keywords));
  return subjectRef;
}

/** A run with nine points, every one ranked `rank`, created at `createdAt`. */
async function seedRun(
  subjectRef: string,
  keyword: string,
  createdAt: Date,
  over: { status?: string; dataSource?: string; radiusM?: number; rank?: number | null } = {},
): Promise<string> {
  const rank = over.rank === undefined ? 3 : over.rank;
  const run = await prisma.localIntelRun.create({
    data: {
      appRef: APP,
      subjectRef,
      kind: RUN_KIND_GRID,
      keyword,
      languageCode: "en",
      subjectPlaceId: "ChIJreportplace0001",
      centerLat: MARKET_IN.center.lat,
      centerLng: MARKET_IN.center.lng,
      gridSize: 3,
      radiusM: over.radiusM ?? 2_000,
      dataSource: over.dataSource ?? "sandbox",
      status: over.status ?? "SUCCEEDED",
      estimateMicroUsd: 0,
      methodologyVersion: 1,
      createdAt,
      finishedAt: createdAt,
      points: {
        create: Array.from({ length: 9 }, (_, i) => ({
          row: Math.floor(i / 3),
          col: i % 3,
          lat: MARKET_IN.center.lat + (Math.floor(i / 3) - 1) * 0.01,
          lng: MARKET_IN.center.lng + ((i % 3) - 1) * 0.01,
          correlationKey: `${keyword}:${i}`,
          submission: "submitted",
          state: "ok",
          rank,
        })),
      },
    },
  });
  return run.id;
}

describeWithTestDatabase("the monthly report's maps section (real Postgres)", () => {
  beforeEach(() => useRuntime());

  afterAll(async () => {
    for (const ref of created) await deleteSubjectData(prisma, APP, ref);
  });

  describe("when the first scan was made, which decides how far back a past report can go", () => {
    it("is the earliest finished scan of any keyword", async () => {
      const ref = await seedSubject(["a", "b"]);
      await seedRun(ref, "a", new Date("2026-09-20T10:00:00Z"));
      await seedRun(ref, "b", new Date("2026-08-05T10:00:00Z"));
      await seedRun(ref, "a", new Date("2026-10-20T10:00:00Z"));
      expect(await loadFirstScanAt(ref)).toEqual(new Date("2026-08-05T10:00:00Z"));
    });

    it("ignores a scan that did not finish, and one made with the other kind of data", async () => {
      const ref = await seedSubject(["a"]);
      await seedRun(ref, "a", new Date("2026-06-01T10:00:00Z"), { status: "FAILED" });
      await seedRun(ref, "a", new Date("2026-06-02T10:00:00Z"), { dataSource: "live" });
      expect(await loadFirstScanAt(ref)).toBeNull();
      await seedRun(ref, "a", new Date("2026-07-02T10:00:00Z"));
      expect(await loadFirstScanAt(ref)).toEqual(new Date("2026-07-02T10:00:00Z"));
    });

    it("is null for a business with no scans, and when the feature is not configured", async () => {
      expect(await loadFirstScanAt(await seedSubject(["a"]))).toBeNull();
      mockRuntime.current = null;
      expect(await loadFirstScanAt("anyone")).toBeNull();
    });
  });

  it("is off when the feature is not configured", async () => {
    mockRuntime.current = null;
    expect(await loadMapsReport({ businessId: "nobody", before: END_OF_MONTH })).toEqual({ state: "off" });
  });

  it("says not set up for a business with no saved setup", async () => {
    expect(await loadMapsReport({ businessId: `report_${randomUUID()}`, before: END_OF_MONTH })).toEqual({ state: "not_set_up" });
  });

  it("says no scans when nothing has finished before the end of the month", async () => {
    const ref = await seedSubject(["pharmacy near me"]);
    await seedRun(ref, "pharmacy near me", new Date("2026-10-20T10:00:00Z"), { status: "FAILED" });
    await seedRun(ref, "pharmacy near me", new Date("2026-11-10T10:00:00Z"));
    expect(await loadMapsReport({ businessId: ref, before: END_OF_MONTH })).toEqual({ state: "no_scans" });
  });

  it("compares the first scan ever made with the latest, as a leading competitor does, however many scans lie between them", async () => {
    const ref = await seedSubject(["pharmacy near me"]);
    const first = await seedRun(ref, "pharmacy near me", new Date("2026-07-20T10:00:00Z"), { rank: 18 });
    await seedRun(ref, "pharmacy near me", new Date("2026-08-20T10:00:00Z"), { rank: 12 });
    await seedRun(ref, "pharmacy near me", new Date("2026-09-20T10:00:00Z"), { rank: 8 });
    const latest = await seedRun(ref, "pharmacy near me", new Date("2026-10-20T10:00:00Z"), { rank: 3 });
    const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
    if (report.state !== "ready") throw new Error(`expected ready, got ${report.state}`);
    const [item] = report.keywords;
    expect(item.baseline?.id).toBe(first);
    expect(item.latest.id).toBe(latest);
    expect(item.comparison).toMatchObject({ comparable: true, averageRankChange: -15 });
  });

  it("uses the first scan ever even when an earlier month's report is opened, and never a scan from after the month", async () => {
    const ref = await seedSubject(["pharmacy near me"]);
    const first = await seedRun(ref, "pharmacy near me", new Date("2026-07-20T10:00:00Z"), { rank: 18 });
    const august = await seedRun(ref, "pharmacy near me", new Date("2026-08-20T10:00:00Z"), { rank: 12 });
    await seedRun(ref, "pharmacy near me", new Date("2026-10-20T10:00:00Z"), { rank: 3 });
    const report = await loadMapsReport({ businessId: ref, before: new Date("2026-09-01T00:00:00Z") });
    if (report.state !== "ready") throw new Error(`expected ready, got ${report.state}`);
    expect(report.keywords[0].baseline?.id).toBe(first);
    expect(report.keywords[0].latest.id).toBe(august);
  });

  it("picks the latest finished scan before the month ended and the first scan ever, and never a later scan", async () => {
    const ref = await seedSubject(["pharmacy near me"]);
    const older = await seedRun(ref, "pharmacy near me", new Date("2026-09-20T10:00:00Z"), { rank: 12 });
    const newer = await seedRun(ref, "pharmacy near me", new Date("2026-10-20T10:00:00Z"), { rank: 3 });
    await seedRun(ref, "pharmacy near me", new Date("2026-10-25T10:00:00Z"), { status: "FAILED" });
    await seedRun(ref, "pharmacy near me", new Date("2026-11-10T10:00:00Z"), { rank: 1 });

    const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
    expect(report.state).toBe("ready");
    if (report.state !== "ready") return;
    const [item] = report.keywords;
    expect(item.latest.id).toBe(newer);
    expect(item.baseline?.id).toBe(older);
    expect(item.latestPoints).toHaveLength(9);
    expect(item.baselinePoints).toHaveLength(9);
    expect(item.comparison).toMatchObject({ comparable: true, averageRankChange: -9 });
    expect(report.dataSource).toBe("sandbox");
    expect(item.latestMap).toEqual({ kind: "plain" });
    expect(item.baselineMap).toEqual({ kind: "plain" });
    expect(report.areaName).toBeNull();
  });

  it("shows one scan with no comparison when it is the first", async () => {
    const ref = await seedSubject(["pharmacy near me"]);
    await seedRun(ref, "pharmacy near me", new Date("2026-10-20T10:00:00Z"));
    const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
    if (report.state !== "ready") throw new Error(`expected ready, got ${report.state}`);
    expect(report.keywords[0]).toMatchObject({ baseline: null, baselinePoints: [], comparison: null });
  });

  it("refuses to compare two scans of different areas, and says why instead of a made-up difference", async () => {
    const ref = await seedSubject(["pharmacy near me"]);
    await seedRun(ref, "pharmacy near me", new Date("2026-09-20T10:00:00Z"), { radiusM: 2_000 });
    await seedRun(ref, "pharmacy near me", new Date("2026-10-20T10:00:00Z"), { radiusM: 5_000 });
    const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
    if (report.state !== "ready") throw new Error(`expected ready, got ${report.state}`);
    expect(report.keywords[0].comparison).toEqual({ comparable: false, reason: "different_settings" });
  });

  it("never mixes real scans into a sample report, or the other way round", async () => {
    const ref = await seedSubject(["pharmacy near me"]);
    await seedRun(ref, "pharmacy near me", new Date("2026-10-20T10:00:00Z"), { dataSource: "live" });
    expect(await loadMapsReport({ businessId: ref, before: END_OF_MONTH })).toEqual({ state: "no_scans" });
  });

  describe("the background behind each map", () => {
    const basemap = { styleVersion: 1, render: jest.fn() };
    const queue = queueMissingBasemaps as jest.MockedFunction<typeof queueMissingBasemaps>;
    const keyFor = (run: Parameters<typeof areaOfRun>[0]) => basemapKey(viewOfArea(areaOfRun(run)), 1);

    beforeEach(() => {
      queue.mockClear();
      delete process.env.LOCAL_INTEL_MAP_TILE_URL;
      useRuntime({ basemap });
    });
    afterEach(() => {
      delete process.env.LOCAL_INTEL_MAP_TILE_URL;
    });

    async function seedTwoScans() {
      const ref = await seedSubject(["pharmacy near me", "pharmacy"]);
      for (const keyword of ["pharmacy near me", "pharmacy"]) {
        await seedRun(ref, keyword, new Date("2026-09-20T10:00:00Z"));
        await seedRun(ref, keyword, new Date("2026-10-20T10:00:00Z"));
      }
      return ref;
    }

    it("shows the plain background and asks for the picture to be drawn, once for the area, when none is stored yet", async () => {
      const ref = await seedTwoScans();
      const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
      if (report.state !== "ready") throw new Error(`expected ready, got ${report.state}`);
      expect(report.keywords.every((k) => k.latestMap.kind === "plain" && k.baselineMap?.kind === "plain")).toBe(true);
      expect(queue).toHaveBeenCalledTimes(1);
      expect(queue.mock.calls[0][0].missing).toHaveLength(1);
    });

    it("uses our own stored picture for every scan of that area, with its credit, and asks for nothing", async () => {
      const ref = await seedTwoScans();
      const first = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
      if (first.state !== "ready") throw new Error("expected ready");
      const key = keyFor(first.keywords[0].latest);
      await putBasemap(prisma, "foundnearby", { key, svg: "<svg/>", attribution: "© OpenStreetMap", attributionUrl: "https://www.openstreetmap.org/copyright" });
      try {
        queue.mockClear();
        const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
        if (report.state !== "ready") throw new Error("expected ready");
        for (const item of report.keywords) {
          expect(item.latestMap).toEqual({ kind: "image", src: `/api/local-intel/basemap/${key}`, attribution: "© OpenStreetMap", attributionUrl: "https://www.openstreetmap.org/copyright" });
          expect(item.baselineMap?.kind).toBe("image");
        }
        expect(queue.mock.calls[0]?.[0].missing ?? []).toEqual([]);
      } finally {
        await prisma.localIntelBasemap.deleteMany({ where: { key } });
      }
    });

    it("does not draw a picture of a different look, so a restyle draws fresh ones", async () => {
      const ref = await seedTwoScans();
      const first = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
      if (first.state !== "ready") throw new Error("expected ready");
      const oldKey = basemapKey(viewOfArea(areaOfRun(first.keywords[0].latest)), 0);
      await putBasemap(prisma, "foundnearby", { key: oldKey, svg: "<svg/>", attribution: "© OpenStreetMap", attributionUrl: "https://www.openstreetmap.org/copyright" });
      try {
        const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
        if (report.state !== "ready") throw new Error("expected ready");
        expect(report.keywords[0].latestMap.kind).toBe("plain");
      } finally {
        await prisma.localIntelBasemap.deleteMany({ where: { key: oldKey } });
      }
    });

    it("lets a paid tile provider win over our own picture, and then asks for nothing to be drawn", async () => {
      process.env.LOCAL_INTEL_MAP_TILE_URL = "https://tiles.example.com/{z}/{x}/{y}.png";
      const ref = await seedTwoScans();
      const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
      if (report.state !== "ready") throw new Error("expected ready");
      expect(report.keywords[0].latestMap.kind).toBe("tiles");
      expect(queue.mock.calls[0]?.[0].missing ?? []).toEqual([]);
    });

    it("keeps the plain background when no map data is set up, and asks for nothing", async () => {
      useRuntime({ basemap: null });
      const ref = await seedTwoScans();
      const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
      if (report.state !== "ready") throw new Error("expected ready");
      expect(report.keywords[0].latestMap.kind).toBe("plain");
      expect(queue.mock.calls[0]?.[0].missing ?? []).toEqual([]);
    });
  });

  it("leaves out keywords with no finished scan, and counts the keywords it does not draw", async () => {
    const keywords = ["a", "b", "c", "d", "e"];
    const ref = await seedSubject(keywords);
    await seedRun(ref, "a", new Date("2026-10-20T10:00:00Z"));
    await seedRun(ref, "c", new Date("2026-10-20T10:00:00Z"));
    await seedRun(ref, "e", new Date("2026-10-20T10:00:00Z"));
    const report = await loadMapsReport({ businessId: ref, before: END_OF_MONTH });
    if (report.state !== "ready") throw new Error(`expected ready, got ${report.state}`);
    expect(REPORT_KEYWORDS_SHOWN).toBe(3);
    expect(report.keywords.map((k) => k.keyword)).toEqual(["a", "c"]);
    expect(report.moreKeywords).toBe(2);
  });
});
