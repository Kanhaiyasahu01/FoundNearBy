import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { DEFAULT_SPEND_CAPS, type SpendCaps } from "@/server/local-intel/config/caps";
import { STANDARD_DEFAULT_LIMITS } from "@/server/local-intel/config/limits";
import type { LiveGuard } from "@/server/local-intel/config/live-guard";
import { SCAN_JOB } from "@/server/local-intel/config/scan-settings";
import { summarizePoints } from "@/server/local-intel/core/rank-metrics";
import { getLocalDataProvider } from "@/server/local-intel/factory";
import { requestGridScan, type RequestGridScanDeps } from "@/server/local-intel/jobs/request-scan";
import { runScanStep, type ScanStepDeps } from "@/server/local-intel/jobs/scan-step";
import type { LocalDataProvider } from "@/server/local-intel/ports/local-data-provider";
import type { HttpTransport } from "@/server/local-intel/ports/transport";
import { dropOldCompetitorNames, getBaselineRun, getLatestRun, getRun, listFinishedRuns, listRecentRuns, listRunPoints } from "@/server/local-intel/store/scans";
import { deleteSubjectData, getSubject, upsertSubject, type SubjectRecord } from "@/server/local-intel/store/subjects";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { LIVE_ENV, SANDBOX_ENV } from "@tests/helpers/local-intel-fake/env";
import { json, mapsItem, mapsReplica, scriptedTransport, userData } from "@tests/helpers/local-intel-fake/dataforseo-replica";
import { MARKET_US } from "@tests/helpers/local-intel-fake/fixtures";

/**
 * The scan flow against a real Postgres and the offline DataForSEO replica (never the network): money reserved under the
 * caps, one lock for every reservation, no point submitted twice, partial and abandoned runs closed honestly, and one app
 * unable to see another's rows.
 */
const APP = `li_app_${Date.now().toString(36)}`;
const OTHER_APP = `${APP}_other`;
const NOW = new Date("2026-12-01T12:00:00Z");
const noSleep = async () => undefined;
const created: { appRef: string; subjectRef: string }[] = [];

function subject(overrides: Partial<SubjectRecord> = {}): SubjectRecord {
  const subjectRef = overrides.subjectRef ?? `subj_${randomUUID()}`;
  created.push({ appRef: overrides.appRef ?? APP, subjectRef });
  return {
    appRef: APP,
    subjectRef,
    placeId: MARKET_US.subjectPlaceId,
    lat: MARKET_US.center.lat,
    lng: MARKET_US.center.lng,
    countryIso: "US",
    languageCode: "en",
    keywords: ["pharmacy", "chemist"],
    gridSize: 3,
    radiusM: 2_000,
    ...overrides,
  };
}

/** The subject ranks 1 at the centre point, 2 at every other point; a rival is always first elsewhere. */
function itemsFor(key: string) {
  const [, , row, col] = key.split(":");
  const centre = row === "1" && col === "1";
  return centre
    ? [mapsItem(1, MARKET_US.subjectPlaceId), mapsItem(2, "rival-a")]
    : [mapsItem(1, "rival-a"), mapsItem(2, MARKET_US.subjectPlaceId), mapsItem(3, "rival-b", { title: "Rival B", address: "9 Side St" })];
}

function sandboxProvider(transport: HttpTransport): LocalDataProvider {
  const provider = getLocalDataProvider(SANDBOX_ENV, { transport, sleep: noSleep, random: () => 0 });
  if (provider === null) throw new Error("test setup: no provider");
  return provider;
}

const GUARD: LiveGuard = {
  testMode: true,
  allowedSubjects: new Set<string>(),
  testBudgetMicroUsd: 800_000,
  maxPointsPerScan: 25,
  minBalanceMicroUsd: 200_000,
  requireKnownBalance: true,
  paused: false,
};

function liveProvider(transport: HttpTransport, subjects: string[]): { provider: LocalDataProvider; guard: LiveGuard } {
  const provider = getLocalDataProvider(
    { ...LIVE_ENV, LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: subjects.join(","), LOCAL_INTEL_TEST_BUDGET_USD: "0.80" },
    { transport, sleep: noSleep, random: () => 0 },
  );
  if (provider === null) throw new Error("test setup: no provider");
  return { provider, guard: { ...GUARD, allowedSubjects: new Set(subjects) } };
}

let clockNow = NOW;
const clock = () => clockNow;

function requestDeps(provider: LocalDataProvider, overrides: Partial<RequestGridScanDeps> = {}): RequestGridScanDeps {
  return { db: prisma, provider, caps: DEFAULT_SPEND_CAPS, liveGuard: null, limits: STANDARD_DEFAULT_LIMITS, clock, newId: randomUUID, ...overrides };
}

function stepDeps(provider: LocalDataProvider, overrides: Partial<ScanStepDeps> = {}): ScanStepDeps {
  return { db: prisma, provider, clock, storeCompetitorIdentity: false, ...overrides };
}

async function request(deps: RequestGridScanDeps, s: SubjectRecord, keyword = "pharmacy") {
  await upsertSubject(prisma, s);
  return requestGridScan(deps, { appRef: s.appRef, subject: s, keyword });
}

function okRunId(result: Awaited<ReturnType<typeof requestGridScan>>): string {
  if (!result.ok) throw new Error(`test setup: expected a scan, got ${result.reason}`);
  return result.runId;
}

describeWithTestDatabase("local-intel scan flow (real Postgres, offline replica)", () => {
  beforeEach(async () => {
    clockNow = NOW;
    // Spend limits sum every live run in the database, so each test starts from none.
    await prisma.localIntelRun.deleteMany({ where: { appRef: { in: [APP, OTHER_APP] } } });
  });

  afterAll(async () => {
    for (const c of created) await deleteSubjectData(prisma, c.appRef, c.subjectRef);
    await prisma.localIntelRun.deleteMany({ where: { appRef: { in: [APP, OTHER_APP] } } });
    await prisma.localIntelSubject.deleteMany({ where: { appRef: { in: [APP, OTHER_APP] } } });
    await prisma.$disconnect();
  });

  describe("a sandbox scan from request to finished heat map", () => {
    it("scores every point, keeps the subject's ranks and settles at zero cost", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0 });
      const provider = sandboxProvider(replica.transport);
      const s = subject();
      const result = await request(requestDeps(provider), s);
      expect(result).toMatchObject({ ok: true, reused: false, dataSource: "sandbox", estimateMicroUsd: 5_400 });
      const runId = okRunId(result);

      const step = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(step).toMatchObject({ finished: true, status: "SUCCEEDED", alert: null });

      const points = await listRunPoints(prisma, runId);
      expect(points).toHaveLength(9);
      expect(points.every((p) => p.state === "ok" && p.submission === "submitted" && p.taskRef !== null)).toBe(true);
      expect(points.find((p) => p.row === 1 && p.col === 1)?.rank).toBe(1);
      expect(points.find((p) => p.row === 0 && p.col === 0)?.rank).toBe(2);
      expect(summarizePoints(points)).toMatchObject({ total: 9, scored: 9, complete: true, averageRank: 1.89 });

      const run = await getRun(prisma, APP, runId);
      expect(run).toMatchObject({ status: "SUCCEEDED", dataSource: "sandbox", estimateMicroUsd: 0, chargedMicroUsd: 0 });
      expect(run?.settledAt).not.toBeNull();
      const ledger = await prisma.localIntelLedger.findMany({ where: { runId }, orderBy: { createdAt: "asc" } });
      expect(ledger.map((l) => [l.kind, l.amountMicroUsd])).toEqual([["RESERVE", 0], ["SETTLE", 0]]);
    });

    it("stores competitor numbers but not names or addresses until the storage decision is accepted", async () => {
      const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
      const s = subject();
      const runId = okRunId(await request(requestDeps(provider), s));
      await runScanStep(stepDeps(provider), { appRef: APP, runId });
      const corner = (await listRunPoints(prisma, runId)).find((p) => p.row === 0 && p.col === 0);
      const rivalB = corner?.sightings.find((x) => x.placeId === "rival-b");
      expect(rivalB).toMatchObject({ rank: 3, rating: 4.5, reviewCount: 120, title: null, address: null });
    });

    it("keeps competitor names when the host says sample data may carry them", async () => {
      const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
      const s = subject();
      const runId = okRunId(await request(requestDeps(provider), s));
      await runScanStep(stepDeps(provider, { storeCompetitorIdentity: true }), { appRef: APP, runId });
      const corner = (await listRunPoints(prisma, runId)).find((p) => p.row === 0 && p.col === 0);
      expect(corner?.sightings.find((x) => x.placeId === "rival-b")).toMatchObject({ title: "Rival B", address: "9 Side St" });
    });

    it("answers a second step on a finished run without doing anything", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0 });
      const provider = sandboxProvider(replica.transport);
      const runId = okRunId(await request(requestDeps(provider), subject()));
      await runScanStep(stepDeps(provider), { appRef: APP, runId });
      const posts = replica.calls.length;
      expect(await runScanStep(stepDeps(provider), { appRef: APP, runId })).toMatchObject({ finished: true, status: "SUCCEEDED" });
      expect(replica.calls).toHaveLength(posts);
    });
  });

  describe("requesting a scan", () => {
    it("refuses a second scan of the same keyword while one is in progress, and says which", async () => {
      const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
      const s = subject();
      const first = okRunId(await request(requestDeps(provider), s));
      const second = await requestGridScan(requestDeps(provider), { appRef: APP, subject: s, keyword: "pharmacy" });
      expect(second).toMatchObject({ ok: false, reason: "already_running", runId: first });
      const other = await requestGridScan(requestDeps(provider), { appRef: APP, subject: s, keyword: "chemist" });
      expect(other.ok).toBe(true);
    });

    type Refusal = { name: string; settings?: Partial<SubjectRecord>; keyword?: string; reason: string };
    const refusals: Refusal[] = [
      { name: "a keyword the business does not track", keyword: "plumber", reason: "unknown_keyword" },
      { name: "a blank keyword", keyword: "  ", reason: "unknown_keyword" },
      { name: "a grid above the plan's limit", settings: { gridSize: 15 }, reason: "over_limit" },
      { name: "too many keywords for the plan", settings: { keywords: Array.from({ length: 11 }, (_, i) => `k${i}`) }, keyword: "k0", reason: "over_limit" },
    ];
    it.each(refusals)("refuses $name before any money is touched", async ({ settings, keyword, reason }) => {
      const provider = sandboxProvider(mapsReplica({ pricePerTask: 0 }).transport);
      const s = subject(settings ?? {});
      const result = await request(requestDeps(provider), s, keyword ?? "pharmacy");
      expect(result).toMatchObject({ ok: false, reason });
      expect(await prisma.localIntelRun.count({ where: { appRef: APP, subjectRef: s.subjectRef } })).toBe(0);
    });

    it("refuses an even grid size as an invalid configuration, not a silent change", async () => {
      const provider = sandboxProvider(mapsReplica({ pricePerTask: 0 }).transport);
      const result = await request(requestDeps(provider), subject({ gridSize: 4 }));
      expect(result.ok).toBe(false);
    });

    it("says map ranking is not available when the live host has no guard, and creates nothing", async () => {
      const provider = getLocalDataProvider(LIVE_ENV, { transport: scriptedTransport().transport, sleep: noSleep });
      if (provider === null) throw new Error("test setup");
      const s = subject();
      const result = await request(requestDeps(provider), s);
      expect(result).toMatchObject({ ok: false, reason: "not_available" });
      expect(await prisma.localIntelRun.count({ where: { appRef: APP, subjectRef: s.subjectRef } })).toBe(0);
    });
  });

  describe("real scans: reservation, caps and settlement", () => {
    it("reserves the estimate, charges what the provider reports, and settles to exactly that", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0.0006 });
      const s = subject();
      const { provider, guard } = liveProvider(replica.transport, [s.subjectRef]);
      const result = await request(requestDeps(provider, { liveGuard: guard }), s);
      expect(result).toMatchObject({ ok: true, dataSource: "live", estimateMicroUsd: 5_400 });
      const runId = okRunId(result);
      expect(await getRun(prisma, APP, runId)).toMatchObject({ estimateMicroUsd: 5_400, chargedMicroUsd: 0, settledAt: null });

      await runScanStep(stepDeps(provider), { appRef: APP, runId });
      const run = await getRun(prisma, APP, runId);
      expect(run).toMatchObject({ status: "SUCCEEDED", chargedMicroUsd: 5_400 });
      expect(run?.settledAt).not.toBeNull();
      const ledger = await prisma.localIntelLedger.findMany({ where: { runId }, orderBy: { createdAt: "asc" } });
      expect(ledger.map((l) => [l.kind, l.amountMicroUsd])).toEqual([["RESERVE", 5_400], ["SETTLE", 5_400]]);
    });

    it("refuses a business that is not on the live allowed list", async () => {
      const s = subject();
      const { provider, guard } = liveProvider(mapsReplica().transport, ["somebody-else"]);
      const result = await request(requestDeps(provider, { liveGuard: guard }), s);
      expect(result).toMatchObject({ ok: false, reason: "live_subject_not_allowed" });
    });

    it("refuses a scan bigger than what is left of the test budget, and leaves no run behind", async () => {
      const s = subject({ gridSize: 13 }); // 169 points = $0.1014
      const { provider, guard } = liveProvider(mapsReplica().transport, [s.subjectRef]);
      const tight: LiveGuard = { ...guard, testBudgetMicroUsd: 50_000, maxPointsPerScan: 200 };
      const result = await request(requestDeps(provider, { liveGuard: tight }), s);
      expect(result).toMatchObject({ ok: false, reason: "live_test_budget" });
      expect(await prisma.localIntelRun.count({ where: { appRef: APP, subjectRef: s.subjectRef } })).toBe(0);
    });

    it.each<[string, SpendCaps, string]>([
      ["the business's monthly cap", { monthlyPerSubjectMicroUsd: 5_000, dailyPlatformMicroUsd: 99_000_000 }, "monthly_cap"],
      ["the platform's daily cap", { monthlyPerSubjectMicroUsd: 99_000_000, dailyPlatformMicroUsd: 5_000 }, "daily_cap"],
    ])("refuses when a scan would pass %s", async (_name, caps, reason) => {
      const s = subject();
      const { provider, guard } = liveProvider(mapsReplica().transport, [s.subjectRef]);
      const result = await request(requestDeps(provider, { liveGuard: guard, caps }), s);
      expect(result).toMatchObject({ ok: false, reason });
    });

    it("lets only one of two simultaneous scans through when there is room for one (the spend lock)", async () => {
      const s = subject();
      const { provider, guard } = liveProvider(mapsReplica().transport, [s.subjectRef]);
      const room: LiveGuard = { ...guard, testBudgetMicroUsd: 8_000 }; // each scan estimates 5,400
      await upsertSubject(prisma, s);
      const deps = requestDeps(provider, { liveGuard: room });
      const results = await Promise.all(
        ["pharmacy", "chemist"].map((keyword) => requestGridScan(deps, { appRef: APP, subject: s, keyword })),
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok && r.reason === "live_test_budget")).toHaveLength(1);
    });

    it("shows an identical recent live scan again instead of buying it twice", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0.0006 });
      const s = subject();
      const { provider, guard } = liveProvider(replica.transport, [s.subjectRef]);
      const deps = requestDeps(provider, { liveGuard: guard });
      const first = okRunId(await request(deps, s));
      await runScanStep(stepDeps(provider), { appRef: APP, runId: first });
      const again = await requestGridScan(deps, { appRef: APP, subject: s, keyword: "pharmacy" });
      expect(again).toMatchObject({ ok: true, runId: first, reused: true, estimateMicroUsd: 0 });
      expect(await prisma.localIntelRun.count({ where: { appRef: APP, subjectRef: s.subjectRef } })).toBe(1);
    });

    it("stops a second real scan of one keyword in a month beyond the plan's allowance", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0.0006 });
      const s = subject();
      const { provider, guard } = liveProvider(replica.transport, [s.subjectRef]);
      const deps = requestDeps(provider, { liveGuard: guard, limits: { ...STANDARD_DEFAULT_LIMITS, scansPerMonth: 1 } });
      const first = okRunId(await request(deps, s));
      await runScanStep(stepDeps(provider), { appRef: APP, runId: first });
      const changed = { ...s, radiusM: 3_000 }; // not an identical scan, so it cannot be reused
      await upsertSubject(prisma, changed);
      const second = await requestGridScan(deps, { appRef: APP, subject: changed, keyword: "pharmacy" });
      expect(second).toMatchObject({ ok: false, reason: "scan_limit" });
    });

    it("gives the money back when the provider account stops the scan before anything is bought", async () => {
      const s = subject();
      // The free balance call is fine; the purchase itself is refused by the provider with an account error.
      const accountStops: HttpTransport = async (request) => (request.method === "GET" ? userData(1) : json({}, 401));
      const { provider, guard } = liveProvider(accountStops, [s.subjectRef]);
      const runId = okRunId(await request(requestDeps(provider, { liveGuard: guard }), s));
      const step = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(step).toMatchObject({ finished: true, status: "FAILED", alert: "account" });
      const run = await getRun(prisma, APP, runId);
      expect(run).toMatchObject({ status: "FAILED", error: "account_problem", chargedMicroUsd: 0 });
      expect(run?.settledAt).not.toBeNull();
      // The reservation no longer counts: a fresh scan fits again under a tight cap.
      const tight = requestDeps(provider, { liveGuard: guard, caps: { monthlyPerSubjectMicroUsd: 5_400, dailyPlatformMicroUsd: 99_000_000 } });
      expect((await requestGridScan(tight, { appRef: APP, subject: s, keyword: "chemist" })).ok).toBe(true);
    });
  });

  describe("never submitting a point twice", () => {
    it("submits each point once when two workers run the same step at the same time", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0 });
      const provider = sandboxProvider(replica.transport);
      const runId = okRunId(await request(requestDeps(provider), subject()));
      await Promise.all([runScanStep(stepDeps(provider), { appRef: APP, runId }), runScanStep(stepDeps(provider), { appRef: APP, runId })]);
      const posted = replica.posted();
      expect(posted).toHaveLength(9);
      expect(new Set(posted).size).toBe(9);
    });

    it("sends only the points that were not accepted when a first attempt was rate limited", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0 });
      let limited = true;
      const transport: HttpTransport = async (request) => {
        if (limited && request.method === "POST") return json({}, 429);
        return replica.transport(request);
      };
      const provider = sandboxProvider(transport);
      const runId = okRunId(await request(requestDeps(provider), subject()));

      const first = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(first).toMatchObject({ finished: false, status: "COLLECTING", pollInMs: SCAN_JOB.firstPollMs, round: 1 });
      expect((await listRunPoints(prisma, runId)).every((p) => p.submission === "pending")).toBe(true);

      limited = false;
      const second = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(second).toMatchObject({ finished: true, status: "SUCCEEDED" });
      expect(new Set(replica.posted()).size).toBe(9);
      expect(replica.posted()).toHaveLength(9);
    });

    it("marks points unknown, and never resubmits them, when a submit ended in a timeout", async () => {
      const failing = scriptedTransport(new Error("timeout"));
      const provider = sandboxProvider(failing.transport);
      const runId = okRunId(await request(requestDeps(provider), subject()));
      const step = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(step).toMatchObject({ finished: true, status: "FAILED" });
      const points = await listRunPoints(prisma, runId);
      expect(points.every((p) => p.submission === "unknown" && p.state === "failed")).toBe(true);
      await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(failing.calls).toHaveLength(1);
    });

    it("treats a point claimed long ago and never recorded as unknown instead of resubmitting it", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0 });
      const provider = sandboxProvider(replica.transport);
      const runId = okRunId(await request(requestDeps(provider), subject()));
      await prisma.localIntelGridPoint.updateMany({
        where: { runId, row: 0 },
        data: { submission: "submitting", updatedAt: new Date(NOW.getTime() - SCAN_JOB.stuckSubmittingMs - 60_000) },
      });
      const step = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(step).toMatchObject({ finished: true, status: "PARTIAL" });
      const points = await listRunPoints(prisma, runId);
      expect(points.filter((p) => p.row === 0).every((p) => p.submission === "unknown" && p.state === "failed")).toBe(true);
      expect(replica.posted()).toHaveLength(6); // only rows 1 and 2 were sent
    });
  });

  describe("partial and abandoned runs", () => {
    it("keeps what worked and shows the run as partial when some results fail", async () => {
      const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0, failTaskGetFor: (key) => key.endsWith(":2:2") }).transport);
      const runId = okRunId(await request(requestDeps(provider), subject()));
      const step = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(step).toMatchObject({ finished: true, status: "PARTIAL" });
      const points = await listRunPoints(prisma, runId);
      expect(points.filter((p) => p.state === "ok")).toHaveLength(8);
      expect(points.find((p) => p.row === 2 && p.col === 2)).toMatchObject({ state: "failed", rank: null });
      expect(summarizePoints(points)).toMatchObject({ scored: 8, failed: 1, complete: false });
    });

    it("waits while results are not ready, then closes the run with a clear reason after the give-up time", async () => {
      const provider = sandboxProvider(mapsReplica({ notReady: true, pricePerTask: 0 }).transport);
      const runId = okRunId(await request(requestDeps(provider), subject()));
      const waiting = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(waiting).toMatchObject({ finished: false, pollInMs: SCAN_JOB.firstPollMs });
      const later = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(later).toMatchObject({ finished: false, pollInMs: SCAN_JOB.laterPollMs, round: 2 });

      clockNow = new Date(NOW.getTime() + SCAN_JOB.giveUpMs + 1);
      const closed = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(closed).toMatchObject({ finished: true, status: "FAILED" });
      const run = await getRun(prisma, APP, runId);
      expect(run).toMatchObject({ status: "FAILED", error: "gave_up_waiting" });
      expect((await listRunPoints(prisma, runId)).every((p) => p.state === "failed")).toBe(true);
    });

    it("does not count the wait for the business to open against a scan: the give-up time runs from when it starts", async () => {
      const provider = sandboxProvider(mapsReplica({ notReady: true, pricePerTask: 0 }).transport);
      const runId = okRunId(await request(requestDeps(provider), subject()));
      const heldUntil = new Date(NOW.getTime() + 20 * 3_600_000); // created now, first step 20 hours later
      clockNow = heldUntil;
      const first = await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(first).toMatchObject({ finished: false, status: "COLLECTING", pollInMs: SCAN_JOB.firstPollMs });
      expect((await getRun(prisma, APP, runId))?.startedAt).toEqual(heldUntil);

      clockNow = new Date(heldUntil.getTime() + SCAN_JOB.giveUpMs - 1_000);
      expect(await runScanStep(stepDeps(provider), { appRef: APP, runId })).toMatchObject({ finished: false });
      clockNow = new Date(heldUntil.getTime() + SCAN_JOB.giveUpMs + 1_000);
      expect(await runScanStep(stepDeps(provider), { appRef: APP, runId })).toMatchObject({ finished: true, status: "FAILED" });
    });

    it("reports a run that does not exist as finished, and does nothing", async () => {
      const provider = sandboxProvider(mapsReplica().transport);
      expect(await runScanStep(stepDeps(provider), { appRef: APP, runId: "no-such-run" })).toMatchObject({ finished: true });
    });
  });

  describe("the real-test fences", () => {
    const refusedWith = async (reason: string, provider: LocalDataProvider, guard: LiveGuard, s: SubjectRecord) => {
      const result = await request(requestDeps(provider, { liveGuard: guard }), s);
      expect(result).toMatchObject({ ok: false, reason });
      expect(await prisma.localIntelRun.count({ where: { appRef: APP, subjectRef: s.subjectRef } })).toBe(0);
    };

    it("buys nothing while paused", async () => {
      const s = subject();
      const replica = mapsReplica();
      const { provider, guard } = liveProvider(replica.transport, [s.subjectRef]);
      await refusedWith("live_paused", provider, { ...guard, paused: true }, s);
      expect(replica.posted()).toHaveLength(0);
    });

    it("refuses a real scan with more points than the per-scan limit", async () => {
      const s = subject({ gridSize: 7 }); // 49 points
      const { provider, guard } = liveProvider(mapsReplica().transport, [s.subjectRef]);
      await refusedWith("live_test_points", provider, { ...guard, maxPointsPerScan: 25 }, s);
    });

    it("refuses when the balance would fall below the reserve", async () => {
      const s = subject();
      const { provider, guard } = liveProvider(mapsReplica({ balanceUsd: 0.2 }).transport, [s.subjectRef]);
      await refusedWith("live_balance_low", provider, guard, s);
    });

    it("refuses when the balance cannot be read, rather than guessing", async () => {
      const s = subject();
      const { provider, guard } = liveProvider(mapsReplica({ balanceUsd: -1 }).transport, [s.subjectRef]);
      await refusedWith("live_balance_unknown", provider, guard, s);
    });

    it("lets a scan through with a healthy balance, and does not look at the balance for the sandbox", async () => {
      const s = subject();
      const { provider, guard } = liveProvider(mapsReplica().transport, [s.subjectRef]);
      expect((await request(requestDeps(provider, { liveGuard: guard }), s)).ok).toBe(true);
      const sandbox = sandboxProvider(mapsReplica({ balanceUsd: -1, pricePerTask: 0 }).transport);
      expect((await request(requestDeps(sandbox), subject())).ok).toBe(true);
    });
  });

  describe("the production profile", () => {
    /** A live provider built the production way: no list, no budget, nothing to tick. */
    function productionProvider(transport: HttpTransport) {
      const provider = getLocalDataProvider({ ...LIVE_ENV, NODE_ENV: "production" }, { transport, sleep: noSleep, random: () => 0 });
      if (provider === null) throw new Error("test setup: no provider");
      const guard: LiveGuard = { testMode: false, allowedSubjects: null, testBudgetMicroUsd: null, maxPointsPerScan: null, minBalanceMicroUsd: 0, requireKnownBalance: false, paused: false };
      return { provider, guard };
    }

    it("lets any business scan with no list or budget configured, and charges what the provider reports", async () => {
      const replica = mapsReplica({ itemsFor, pricePerTask: 0.0006 });
      const { provider, guard } = productionProvider(replica.transport);
      const s = subject({ gridSize: 7 }); // 49 points, past the test profile's limit
      const runId = okRunId(await request(requestDeps(provider, { liveGuard: guard }), s));
      await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(await getRun(prisma, APP, runId)).toMatchObject({ status: "SUCCEEDED", dataSource: "live", chargedMicroUsd: 49 * 600 });
    });

    it("does not stop a scan just because the balance could not be read", async () => {
      const { provider, guard } = productionProvider(mapsReplica({ balanceUsd: -1 }).transport);
      expect((await request(requestDeps(provider, { liveGuard: guard }), subject())).ok).toBe(true);
    });

    it("still stops at the caps and the pause switch, and buys nothing", async () => {
      const s = subject();
      const { provider, guard } = productionProvider(mapsReplica().transport);
      expect(await request(requestDeps(provider, { liveGuard: { ...guard, paused: true } }), s)).toMatchObject({ ok: false, reason: "live_paused" });
      const tight = { monthlyPerSubjectMicroUsd: 5_000, dailyPlatformMicroUsd: 99_000_000 };
      expect(await request(requestDeps(provider, { liveGuard: guard, caps: tight }), s)).toMatchObject({ ok: false, reason: "monthly_cap" });
    });
  });

  describe("history and the before scan", () => {
    it("lists the newest runs first for the active data source only, and finds the first finished scan", async () => {
      const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
      const s = subject();
      await upsertSubject(prisma, s);
      const deps = requestDeps(provider);
      const ids: string[] = [];
      for (const day of [1, 2, 3]) {
        clockNow = new Date(NOW.getTime() + day * 86_400_000);
        const id = okRunId(await requestGridScan(deps, { appRef: APP, subject: s, keyword: "pharmacy" }));
        await runScanStep(stepDeps(provider), { appRef: APP, runId: id });
        ids.push(id);
      }
      const recent = await listRecentRuns(prisma, { appRef: APP, subjectRef: s.subjectRef, dataSource: "sandbox", take: 2 });
      expect(recent.map((r) => r.id)).toEqual([ids[2], ids[1]]);
      expect(await listRecentRuns(prisma, { appRef: APP, subjectRef: s.subjectRef, dataSource: "live", take: 5 })).toEqual([]);
      const baseline = await getBaselineRun(prisma, { appRef: APP, subjectRef: s.subjectRef, keyword: "pharmacy", dataSource: "sandbox" });
      expect(baseline?.id).toBe(ids[0]);
    });

    it("lists finished scans of one keyword newest first, stopping before a date, for the monthly report", async () => {
      const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
      const s = subject();
      await upsertSubject(prisma, s);
      const deps = requestDeps(provider);
      const ids: string[] = [];
      for (const day of [1, 2, 3]) {
        clockNow = new Date(NOW.getTime() + day * 86_400_000);
        const id = okRunId(await requestGridScan(deps, { appRef: APP, subject: s, keyword: "pharmacy" }));
        await runScanStep(stepDeps(provider), { appRef: APP, runId: id });
        ids.push(id);
      }
      const scope = { appRef: APP, subjectRef: s.subjectRef, keyword: "pharmacy", dataSource: "sandbox" as const };
      const farFuture = new Date(NOW.getTime() + 30 * 86_400_000);
      expect((await listFinishedRuns(prisma, { ...scope, before: farFuture, take: 2 })).map((r) => r.id)).toEqual([ids[2], ids[1]]);

      const newest = await getRun(prisma, APP, ids[2]);
      const beforeNewest = await listFinishedRuns(prisma, { ...scope, before: newest?.createdAt as Date, take: 5 });
      expect(beforeNewest.map((r) => r.id)).toEqual([ids[1], ids[0]]);

      expect(await listFinishedRuns(prisma, { ...scope, keyword: "someone else", before: farFuture, take: 5 })).toEqual([]);
      expect(await listFinishedRuns(prisma, { ...scope, dataSource: "live", before: farFuture, take: 5 })).toEqual([]);
      expect(await listFinishedRuns(prisma, { ...scope, appRef: OTHER_APP, before: farFuture, take: 5 })).toEqual([]);
    });

    describe("competitor names are kept for the newest two scans only", () => {
      const rivalB = (points: Awaited<ReturnType<typeof listRunPoints>>) => points.flatMap((p) => p.sightings).filter((x) => x.placeId === "rival-b");

      async function scanOnDay(provider: LocalDataProvider, s: SubjectRecord, day: number, keyword = "pharmacy") {
        clockNow = new Date(NOW.getTime() + day * 86_400_000);
        const id = okRunId(await requestGridScan(requestDeps(provider), { appRef: APP, subject: s, keyword }));
        await runScanStep(stepDeps(provider, { storeCompetitorIdentity: true }), { appRef: APP, runId: id });
        return id;
      }

      it("clears names and addresses from older scans, keeping every rank, rating and place id", async () => {
        const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
        const s = subject();
        await upsertSubject(prisma, s);
        const first = await scanOnDay(provider, s, 1);
        const second = await scanOnDay(provider, s, 2);
        expect(rivalB(await listRunPoints(prisma, first)).every((x) => x.title === "Rival B")).toBe(true);

        const third = await scanOnDay(provider, s, 3);
        const [firstPoints, secondPoints, thirdPoints] = await Promise.all([first, second, third].map((id) => listRunPoints(prisma, id)));
        expect(rivalB(firstPoints).length).toBeGreaterThan(0);
        expect(rivalB(firstPoints).every((x) => x.title === null && x.address === null && x.rank === 3 && x.rating === 4.5 && x.reviewCount === 120)).toBe(true);
        expect(rivalB(secondPoints).every((x) => x.title === "Rival B" && x.address === "9 Side St")).toBe(true);
        expect(rivalB(thirdPoints).every((x) => x.title === "Rival B")).toBe(true);
        expect(firstPoints.map((p) => p.rank)).toEqual(thirdPoints.map((p) => p.rank));
      });

      it("moves on with each new scan: after the fourth, the first two are cleared", async () => {
        const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
        const s = subject();
        await upsertSubject(prisma, s);
        const ids: string[] = [];
        for (const day of [1, 2, 3, 4]) ids.push(await scanOnDay(provider, s, day));
        const named = await Promise.all(ids.map(async (id) => rivalB(await listRunPoints(prisma, id)).some((x) => x.title !== null)));
        expect(named).toEqual([false, false, true, true]);
      });

      it("only touches the same keyword", async () => {
        const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
        const s = subject();
        await upsertSubject(prisma, s);
        const other = await scanOnDay(provider, s, 1, "chemist");
        for (const day of [2, 3, 4]) await scanOnDay(provider, s, day);
        expect(rivalB(await listRunPoints(prisma, other)).every((x) => x.title === "Rival B")).toBe(true);
      });

      it("does nothing, and can be repeated, when no names are stored", async () => {
        const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
        const s = subject();
        await upsertSubject(prisma, s);
        for (const day of [1, 2, 3]) {
          clockNow = new Date(NOW.getTime() + day * 86_400_000);
          const id = okRunId(await requestGridScan(requestDeps(provider), { appRef: APP, subject: s, keyword: "pharmacy" }));
          await runScanStep(stepDeps(provider), { appRef: APP, runId: id });
        }
        const scope = { appRef: APP, subjectRef: s.subjectRef, keyword: "pharmacy", dataSource: "sandbox" as const, keep: 2 };
        expect(await dropOldCompetitorNames(prisma, scope)).toBe(0);
        expect(await dropOldCompetitorNames(prisma, scope)).toBe(0);
      });

      it("reports how many points it cleared, and clears nothing the second time", async () => {
        const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
        const s = subject();
        await upsertSubject(prisma, s);
        for (const day of [1, 2]) await scanOnDay(provider, s, day);
        const scope = { appRef: APP, subjectRef: s.subjectRef, keyword: "pharmacy", dataSource: "sandbox" as const };
        expect(await dropOldCompetitorNames(prisma, { ...scope, keep: 1 })).toBeGreaterThan(0);
        expect(await dropOldCompetitorNames(prisma, { ...scope, keep: 1 })).toBe(0);
      });
    });

    it("leaves scans that did not finish out of the monthly report list", async () => {
      const provider = sandboxProvider(mapsReplica({ notReady: true, pricePerTask: 0 }).transport);
      const s = subject();
      await request(requestDeps(provider), s);
      const scope = { appRef: APP, subjectRef: s.subjectRef, keyword: "pharmacy", dataSource: "sandbox" as const };
      expect(await listFinishedRuns(prisma, { ...scope, before: new Date(NOW.getTime() + 30 * 86_400_000), take: 5 })).toEqual([]);
    });

    it("ignores scans that did not finish when picking the before scan", async () => {
      const provider = sandboxProvider(mapsReplica({ notReady: true, pricePerTask: 0 }).transport);
      const s = subject();
      await request(requestDeps(provider), s);
      expect(await getBaselineRun(prisma, { appRef: APP, subjectRef: s.subjectRef, keyword: "pharmacy", dataSource: "sandbox" })).toBeNull();
    });
  });

  describe("one app can never see another's rows", () => {
    it("does not return a run, a subject or latest results across apps, and deletes only its own", async () => {
      const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
      const mine = subject();
      const theirs = subject({ appRef: OTHER_APP, subjectRef: mine.subjectRef });
      const myRun = okRunId(await request(requestDeps(provider), mine));
      await upsertSubject(prisma, theirs);
      expect(await getRun(prisma, OTHER_APP, myRun)).toBeNull();
      expect(await runScanStep(stepDeps(provider), { appRef: OTHER_APP, runId: myRun })).toMatchObject({ finished: true });
      expect((await getRun(prisma, APP, myRun))?.status).toBe("QUEUED");
      expect(await getLatestRun(prisma, { appRef: OTHER_APP, subjectRef: mine.subjectRef, keyword: "pharmacy", dataSource: "sandbox" })).toBeNull();
      expect((await getSubject(prisma, OTHER_APP, mine.subjectRef))?.appRef).toBe(OTHER_APP);

      expect(await deleteSubjectData(prisma, OTHER_APP, mine.subjectRef)).toBe(0);
      expect(await getSubject(prisma, OTHER_APP, mine.subjectRef)).toBeNull();
      expect(await getRun(prisma, APP, myRun)).not.toBeNull();
      expect(await getSubject(prisma, APP, mine.subjectRef)).not.toBeNull();
    });

    it("deletes every run, point and ledger row of a subject on request", async () => {
      const provider = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
      const s = subject();
      const runId = okRunId(await request(requestDeps(provider), s));
      await runScanStep(stepDeps(provider), { appRef: APP, runId });
      expect(await deleteSubjectData(prisma, APP, s.subjectRef)).toBe(1);
      expect(await prisma.localIntelGridPoint.count({ where: { runId } })).toBe(0);
      expect(await prisma.localIntelLedger.count({ where: { runId } })).toBe(0);
      expect(await getSubject(prisma, APP, s.subjectRef)).toBeNull();
    });

    it("never mixes sandbox and live runs when choosing the latest", async () => {
      const s = subject();
      const sandbox = sandboxProvider(mapsReplica({ itemsFor, pricePerTask: 0 }).transport);
      const sandboxRun = okRunId(await request(requestDeps(sandbox), s));
      const { provider, guard } = liveProvider(mapsReplica({ itemsFor }).transport, [s.subjectRef]);
      const liveRun = okRunId(await requestGridScan(requestDeps(provider, { liveGuard: guard }), { appRef: APP, subject: s, keyword: "pharmacy" }));
      expect((await getLatestRun(prisma, { appRef: APP, subjectRef: s.subjectRef, keyword: "pharmacy", dataSource: "sandbox" }))?.id).toBe(sandboxRun);
      expect((await getLatestRun(prisma, { appRef: APP, subjectRef: s.subjectRef, keyword: "pharmacy", dataSource: "live" }))?.id).toBe(liveRun);
    });
  });
});
