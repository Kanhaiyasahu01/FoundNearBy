import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { DEFAULT_SPEND_CAPS } from "@/server/local-intel/config/caps";
import { STANDARD_DEFAULT_LIMITS } from "@/server/local-intel/config/limits";
import { staggerDay } from "@/server/local-intel/core/schedule";
import { getLocalDataProvider } from "@/server/local-intel/factory";
import { deleteSubjectData, getSubject, setScanDay, upsertSubject, type SubjectRecord } from "@/server/local-intel/store/subjects";
import { queueMapsRanking } from "@/server/local-intel-app/agent";
import { ensureSubjectFromGoogle } from "@/server/local-intel-app/auto-setup";
import { msUntilOpen, parseOpeningHours } from "@/server/local-intel-app/business-hours";
import { enqueueScanStep } from "@/server/local-intel-app/jobs";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { SANDBOX_ENV } from "@tests/helpers/local-intel-fake/env";
import { mapsReplica } from "@tests/helpers/local-intel-fake/dataforseo-replica";
import { MARKET_IN } from "@tests/helpers/local-intel-fake/fixtures";

/**
 * The AI agent's monthly scan: it sets a business up from Google when needed and starts each keyword's scan when it is due,
 * once a month, on a day that depends on the business. Google and the job queue are stubbed; the database is real.
 */
const mockRuntime: { current: unknown } = { current: null };
jest.mock("@/server/local-intel-app/runtime", () => ({
  LOCAL_INTEL_APP_REF: "foundnearby",
  getLocalIntelRuntime: () => mockRuntime.current,
}));
jest.mock("@/server/local-intel-app/auto-setup", () => ({ ensureSubjectFromGoogle: jest.fn() }));
jest.mock("@/server/local-intel-app/jobs", () => ({ enqueueScanStep: jest.fn(async () => undefined) }));

const setup = ensureSubjectFromGoogle as jest.MockedFunction<typeof ensureSubjectFromGoogle>;
const enqueue = enqueueScanStep as jest.MockedFunction<typeof enqueueScanStep>;
const created: string[] = [];

/** A subject reference whose scan day is not the 1st, so "before the day" can be tested. */
function subjectRefWithLateDay(): string {
  for (;;) {
    const ref = `agent_${randomUUID()}`;
    if (staggerDay(ref) >= 3) return ref;
  }
}

function subjectFor(subjectRef: string): SubjectRecord {
  return {
    appRef: "foundnearby",
    subjectRef,
    placeId: "ChIJagentplace0001",
    lat: MARKET_IN.center.lat,
    lng: MARKET_IN.center.lng,
    countryIso: "IN",
    languageCode: "en",
    keywords: ["pharmacy near me", "pharmacy"],
    gridSize: 3,
    radiusM: 2_000,
  };
}

function useRuntime(overrides: Record<string, unknown> = {}) {
  const provider = getLocalDataProvider(SANDBOX_ENV, { transport: mapsReplica({ pricePerTask: 0 }).transport, sleep: async () => undefined, random: () => 0 });
  mockRuntime.current = {
    provider,
    caps: DEFAULT_SPEND_CAPS,
    liveGuard: null,
    limits: STANDARD_DEFAULT_LIMITS,
    testProfile: false,
    manualControls: false,
    agentScans: true,
    storeCompetitorIdentity: true,
    ...overrides,
  };
}

async function runsOf(subjectRef: string) {
  return prisma.localIntelRun.findMany({ where: { appRef: "foundnearby", subjectRef }, orderBy: { createdAt: "asc" } });
}

describeWithTestDatabase("the AI agent's monthly Maps ranking scan (real Postgres)", () => {
  beforeEach(() => {
    setup.mockReset();
    enqueue.mockClear();
    useRuntime();
  });

  afterAll(async () => {
    for (const ref of created) await deleteSubjectData(prisma, "foundnearby", ref);
    await prisma.$disconnect();
  });

  /** Registers a subject the stubbed setup will return. */
  async function newSubject() {
    const ref = subjectRefWithLateDay();
    created.push(ref);
    const subject = subjectFor(ref);
    await upsertSubject(prisma, subject);
    setup.mockResolvedValue({ ok: true, created: false, subject });
    return { ref, subject };
  }

  const onDay = (ref: string, month = 11) => new Date(Date.UTC(2026, month, staggerDay(ref), 6, 0, 0));

  it("starts one scan per keyword when the subject's day arrives, and queues each", async () => {
    const { ref } = await newSubject();
    await queueMapsRanking(ref, onDay(ref));
    const runs = await runsOf(ref);
    expect(runs.map((r) => r.keyword).sort()).toEqual(["pharmacy", "pharmacy near me"]);
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue.mock.calls.map((c) => c[1]).sort()).toEqual(runs.map((r) => r.id).sort());
  });

  it("makes the very first scan at once, whatever the day of the month, like a leading competitor's baseline within minutes of signup", async () => {
    const { ref } = await newSubject(); // its staggered day is the 3rd or later
    await queueMapsRanking(ref, new Date(Date.UTC(2026, 11, 1, 6)));
    expect(await runsOf(ref)).toHaveLength(2);
    expect(enqueue).toHaveBeenCalledTimes(2);
  });

  it("then waits for the subject's day of the month before the next scan", async () => {
    const { ref } = await newSubject();
    await queueMapsRanking(ref, onDay(ref, 10));
    await prisma.localIntelRun.updateMany({ where: { appRef: "foundnearby", subjectRef: ref }, data: { status: "SUCCEEDED", settledAt: new Date(), finishedAt: new Date() } });
    enqueue.mockClear();
    await queueMapsRanking(ref, new Date(Date.UTC(2026, 11, staggerDay(ref) - 1, 6)));
    expect(await runsOf(ref)).toHaveLength(2);
    expect(enqueue).not.toHaveBeenCalled();
    await queueMapsRanking(ref, onDay(ref, 11));
    expect(await runsOf(ref)).toHaveLength(4);
  });

  it("does not scan twice in the same month, however often the daily run calls it", async () => {
    const { ref } = await newSubject();
    await queueMapsRanking(ref, onDay(ref));
    await queueMapsRanking(ref, new Date(onDay(ref).getTime() + 86_400_000));
    await queueMapsRanking(ref, new Date(onDay(ref).getTime() + 2 * 86_400_000));
    expect(await runsOf(ref)).toHaveLength(2);
    expect(enqueue).toHaveBeenCalledTimes(2);
  });

  it("scans again the next month", async () => {
    const { ref } = await newSubject();
    await queueMapsRanking(ref, onDay(ref, 10));
    await prisma.localIntelRun.updateMany({ where: { appRef: "foundnearby", subjectRef: ref }, data: { status: "SUCCEEDED", settledAt: new Date(), finishedAt: new Date() } });
    await queueMapsRanking(ref, onDay(ref, 11));
    expect(await runsOf(ref)).toHaveLength(4);
  });

  it("tries again the next day when a scan failed before anything was bought", async () => {
    const { ref } = await newSubject();
    await queueMapsRanking(ref, onDay(ref));
    await prisma.localIntelRun.updateMany({ where: { appRef: "foundnearby", subjectRef: ref }, data: { status: "FAILED", chargedMicroUsd: 0, settledAt: new Date(), finishedAt: new Date() } });
    enqueue.mockClear();
    await queueMapsRanking(ref, new Date(onDay(ref).getTime() + 86_400_000));
    expect(await runsOf(ref)).toHaveLength(4);
    expect(enqueue).toHaveBeenCalledTimes(2);
  });

  it("does nothing, and does not even read Google, when monthly scans are off", async () => {
    const { ref } = await newSubject();
    useRuntime({ agentScans: false });
    await queueMapsRanking(ref, onDay(ref));
    expect(setup).not.toHaveBeenCalled();
    expect(await runsOf(ref)).toHaveLength(0);
  });

  it("does nothing when Maps ranking is not set up at all", async () => {
    mockRuntime.current = null;
    await queueMapsRanking("whoever", new Date());
    expect(setup).not.toHaveBeenCalled();
  });

  it("skips quietly when the business cannot be set up from Google", async () => {
    const { ref } = await newSubject();
    setup.mockResolvedValue({ ok: false, reason: "no_coordinates", message: "Google did not give this listing's map location." });
    await queueMapsRanking(ref, onDay(ref));
    expect(await runsOf(ref)).toHaveLength(0);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("asks for the setup without forcing it, so an existing setup is never overwritten", async () => {
    const { ref } = await newSubject();
    await queueMapsRanking(ref, onDay(ref));
    expect(setup).toHaveBeenCalledWith(ref, { force: false });
  });

  describe("the day of the month the owner chooses, like a leading competitor", () => {
    const at = (day: number, month = 11) => new Date(Date.UTC(2026, month, day, 6, 0, 0));
    /** The real setup always returns the subject as stored now, so the stub must too once the day has changed. */
    const refreshSetup = async (ref: string) => {
      const subject = await getSubject(prisma, "foundnearby", ref);
      setup.mockResolvedValue({ ok: true, created: false, subject: subject as SubjectRecord });
    };

    it("stores the chosen day, reads it back, and goes back to the staggered day when it is cleared", async () => {
      const { ref } = await newSubject();
      expect((await getSubject(prisma, "foundnearby", ref))?.scanDay).toBeNull();
      expect(await setScanDay(prisma, "foundnearby", ref, 14)).toBe(true);
      expect((await getSubject(prisma, "foundnearby", ref))?.scanDay).toBe(14);
      expect(await setScanDay(prisma, "foundnearby", ref, null)).toBe(true);
      expect((await getSubject(prisma, "foundnearby", ref))?.scanDay).toBeNull();
    });

    it("refuses a day that is not a whole number from 1 to 28, and changes nothing", async () => {
      const { ref } = await newSubject();
      await setScanDay(prisma, "foundnearby", ref, 9);
      for (const bad of [0, 29, 31, -1, 2.5, Number.NaN]) await expect(setScanDay(prisma, "foundnearby", ref, bad)).rejects.toBeInstanceOf(RangeError);
      expect((await getSubject(prisma, "foundnearby", ref))?.scanDay).toBe(9);
    });

    it("says false for a business with no setup, and never touches another app's subject", async () => {
      expect(await setScanDay(prisma, "foundnearby", `nobody_${randomUUID()}`, 10)).toBe(false);
      const { ref } = await newSubject();
      expect(await setScanDay(prisma, "another-app", ref, 10)).toBe(false);
      expect((await getSubject(prisma, "foundnearby", ref))?.scanDay).toBeNull();
    });

    it("is kept when the settings are saved again, so re-running setup from Google never undoes the owner's choice", async () => {
      const { ref, subject } = await newSubject();
      await setScanDay(prisma, "foundnearby", ref, 20);
      await upsertSubject(prisma, { ...subject, keywords: ["pharmacy", "chemist"], radiusM: 3_000 });
      const after = await getSubject(prisma, "foundnearby", ref);
      expect(after).toMatchObject({ scanDay: 20, radiusM: 3_000 });
    });

    /** A business whose first scan was made last month, so the chosen day now decides when the next one is made. */
    async function scannedLastMonth(day: number) {
      const { ref } = await newSubject();
      await queueMapsRanking(ref, at(15, 10));
      await prisma.localIntelRun.updateMany({ where: { appRef: "foundnearby", subjectRef: ref }, data: { status: "SUCCEEDED", settledAt: new Date(), finishedAt: new Date() } });
      await setScanDay(prisma, "foundnearby", ref, day);
      await refreshSetup(ref);
      enqueue.mockClear();
      return ref;
    }

    it("scans on the chosen day, not on the staggered one, and not before it", async () => {
      const ref = await scannedLastMonth(20);
      await queueMapsRanking(ref, at(19));
      expect(await runsOf(ref)).toHaveLength(2);
      expect(enqueue).not.toHaveBeenCalled();
      await queueMapsRanking(ref, at(20));
      expect(await runsOf(ref)).toHaveLength(4);
      expect(enqueue).toHaveBeenCalledTimes(2);
    });

    it("scans earlier than the staggered day when the owner chooses the 1st", async () => {
      const ref = await scannedLastMonth(1); // its staggered day is not the 1st
      await queueMapsRanking(ref, at(1));
      expect(await runsOf(ref)).toHaveLength(4);
    });

    it("does not hold the very first scan back for the chosen day", async () => {
      const { ref } = await newSubject();
      await setScanDay(prisma, "foundnearby", ref, 25);
      await refreshSetup(ref);
      await queueMapsRanking(ref, at(2));
      expect(await runsOf(ref)).toHaveLength(2);
    });

    it("still scans once a month however the day is changed", async () => {
      const { ref } = await newSubject();
      await setScanDay(prisma, "foundnearby", ref, 5);
      await refreshSetup(ref);
      await queueMapsRanking(ref, at(6));
      await setScanDay(prisma, "foundnearby", ref, 8);
      await refreshSetup(ref);
      await queueMapsRanking(ref, at(9));
      expect(await runsOf(ref)).toHaveLength(2);
    });
  });

  describe("scans while the business is open, like a leading competitor", () => {
    const orgIds: string[] = [];
    const days = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
    const everyDay = (from: [number, number], to: [number, number]) => ({
      periods: days.map((day) => ({ openDay: day, closeDay: day, openTime: { hours: from[0], minutes: from[1] }, closeTime: { hours: to[0], minutes: to[1] } })),
    });

    afterAll(async () => {
      await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    });

    /** A real business whose id is the subject's reference, with the given stored weekly hours (or none). */
    async function businessWithHours(regularHours: unknown) {
      const org = await prisma.organization.create({ data: { name: `li-hours-${Date.now()}-${orgIds.length}` }, select: { id: true } });
      orgIds.push(org.id);
      const business = await prisma.business.create({
        data: { organizationId: org.id, name: "Hours Test Pharmacy", category: "Pharmacy", type: "STOREFRONT", locations: { create: { city: "Jogipur", ...(regularHours === undefined ? {} : { regularHours: regularHours as object }) } } },
        select: { id: true },
      });
      created.push(business.id);
      const subject = subjectFor(business.id);
      await upsertSubject(prisma, subject);
      setup.mockResolvedValue({ ok: true, created: false, subject });
      return business.id;
    }

    const delays = () => enqueue.mock.calls.map((call) => call[3]);

    it("starts at once when the business is open", async () => {
      const id = await businessWithHours(everyDay([0, 0], [24, 0]));
      await queueMapsRanking(id, onDay(id));
      expect(delays()).toEqual([0, 0]);
    });

    it("creates the scan now but holds its first step until opening time when the business is closed", async () => {
      const id = await businessWithHours(everyDay([3, 0], [4, 0]));
      const now = onDay(id);
      await queueMapsRanking(id, now);
      const { config } = await loadPostAutopilot(id);
      const expected = msUntilOpen(parseOpeningHours(everyDay([3, 0], [4, 0])), config.timeZone, now);
      expect(expected).toBeGreaterThan(0);
      expect(expected).toBeLessThanOrEqual(24 * 3_600_000);
      expect(delays()).toEqual([expected, expected]);
      expect(await runsOf(id)).toHaveLength(2);
    });

    it("counts a held scan as this month's, so a second daily run does not start another", async () => {
      const id = await businessWithHours(everyDay([3, 0], [4, 0]));
      await queueMapsRanking(id, onDay(id));
      await queueMapsRanking(id, new Date(onDay(id).getTime() + 3_600_000));
      expect(await runsOf(id)).toHaveLength(2);
      expect(enqueue).toHaveBeenCalledTimes(2);
    });

    it("never holds a scan back when the business has not set its hours", async () => {
      const id = await businessWithHours(undefined);
      await queueMapsRanking(id, onDay(id));
      expect(delays()).toEqual([0, 0]);
    });

    it("never holds a scan back for hours it cannot read", async () => {
      const id = await businessWithHours({ periods: "not hours" });
      await queueMapsRanking(id, onDay(id));
      expect(delays()).toEqual([0, 0]);
    });
  });
});
