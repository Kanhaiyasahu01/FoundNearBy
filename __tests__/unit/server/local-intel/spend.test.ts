import { DEFAULT_SPEND_CAPS, PRODUCTION_DAILY_CAP_MICRO_USD, readSpendCaps } from "@/server/local-intel/config/caps";
import { largestGridWithin, readLiveGuard, testGuardEnabled, type LiveGuard } from "@/server/local-intel/config/live-guard";
import { LocalIntelCoreError } from "@/server/local-intel/core/errors";
import { decideSpend, type SpendSnapshot } from "@/server/local-intel/core/spend";

const guard: LiveGuard = {
  testMode: true,
  allowedSubjects: new Set(["biz-1", "biz-2"]),
  testBudgetMicroUsd: 800_000,
  maxPointsPerScan: 25,
  minBalanceMicroUsd: 200_000,
  requireKnownBalance: true,
  paused: false,
};
/** The production profile: no list, no test budget, no point limit, an unknown balance does not stop a scan. */
const production: LiveGuard = {
  testMode: false,
  allowedSubjects: null,
  testBudgetMicroUsd: null,
  maxPointsPerScan: null,
  minBalanceMicroUsd: 0,
  requireKnownBalance: false,
  paused: false,
};
const empty: SpendSnapshot = { subjectMonthMicroUsd: 0, platformDayMicroUsd: 0, liveTestMicroUsd: 0 };
const live = (estimateMicroUsd: number, subjectRef = "biz-1", extra: { pointCount?: number; liveBalanceMicroUsd?: number | null } = {}) => ({
  subjectRef,
  dataSource: "live" as const,
  estimateMicroUsd,
  pointCount: 9,
  liveBalanceMicroUsd: 1_000_000 as number | null,
  ...extra,
});

describe("decideSpend: the approved caps", () => {
  it("starts at $2.50 a month per business and $0.50 a day for the platform", () => {
    expect(DEFAULT_SPEND_CAPS).toEqual({ monthlyPerSubjectMicroUsd: 2_500_000, dailyPlatformMicroUsd: 500_000 });
  });
});

describe("decideSpend: sandbox", () => {
  it("always passes, whatever the snapshot, because a sandbox answer costs nothing and never counts", () => {
    const full: SpendSnapshot = { subjectMonthMicroUsd: 9e9, platformDayMicroUsd: 9e9, liveTestMicroUsd: 9e9 };
    expect(decideSpend({ subjectRef: "anyone", dataSource: "sandbox", estimateMicroUsd: 5_000_000, pointCount: 169, liveBalanceMicroUsd: null }, full, DEFAULT_SPEND_CAPS, null)).toEqual({ ok: true });
  });
});

describe("decideSpend: live", () => {
  const caps = { monthlyPerSubjectMicroUsd: 2_500_000, dailyPlatformMicroUsd: 1_000_000 };

  it("passes inside every limit", () => {
    expect(decideSpend(live(100_000), empty, caps, guard)).toEqual({ ok: true });
  });

  it("refuses when real scans are not switched on", () => {
    const d = decideSpend(live(1), empty, caps, null);
    expect(d).toMatchObject({ ok: false, reason: "live_not_enabled", remainingMicroUsd: null });
  });

  it("refuses a subject that is not on the allowed list", () => {
    expect(decideSpend(live(1, "someone-else"), empty, caps, guard)).toMatchObject({ ok: false, reason: "live_subject_not_allowed" });
  });

  it("allows spending exactly up to the test budget and refuses one micro-dollar more", () => {
    const spent: SpendSnapshot = { ...empty, liveTestMicroUsd: 700_000 };
    expect(decideSpend(live(100_000), spent, caps, guard)).toEqual({ ok: true });
    const refused = decideSpend(live(100_001), spent, caps, guard);
    expect(refused).toMatchObject({ ok: false, reason: "live_test_budget", remainingMicroUsd: 100_000 });
    if (!refused.ok) expect(refused.message).toContain("$0.10");
  });

  it("refuses over the monthly cap for one business, saying what is left", () => {
    const spent: SpendSnapshot = { ...empty, subjectMonthMicroUsd: 2_450_000 };
    const wide: LiveGuard = { ...guard, testBudgetMicroUsd: 50_000_000 };
    const d = decideSpend(live(60_000), spent, caps, wide);
    expect(d).toMatchObject({ ok: false, reason: "monthly_cap", remainingMicroUsd: 50_000 });
  });

  it("refuses over the platform's daily cap", () => {
    const spent: SpendSnapshot = { ...empty, platformDayMicroUsd: 990_000 };
    const wide: LiveGuard = { ...guard, testBudgetMicroUsd: 50_000_000 };
    const d = decideSpend(live(20_000), spent, caps, wide);
    expect(d).toMatchObject({ ok: false, reason: "daily_cap", remainingMicroUsd: 10_000 });
  });

  it("reports the first limit that refuses, in a fixed order (guard, subject, test budget, monthly, daily)", () => {
    const everything: SpendSnapshot = { subjectMonthMicroUsd: 9e9, platformDayMicroUsd: 9e9, liveTestMicroUsd: 9e9 };
    expect(decideSpend(live(1, "other"), everything, caps, guard)).toMatchObject({ reason: "live_subject_not_allowed" });
    expect(decideSpend(live(1), everything, caps, guard)).toMatchObject({ reason: "live_test_budget" });
    const wide: LiveGuard = { ...guard, testBudgetMicroUsd: 1e12 };
    expect(decideSpend(live(1), everything, caps, wide)).toMatchObject({ reason: "monthly_cap" });
  });

  it("refuses while paused, whatever else is fine", () => {
    expect(decideSpend(live(1), empty, caps, { ...guard, paused: true })).toMatchObject({ ok: false, reason: "live_paused" });
  });

  it("refuses a scan with more points than the per-scan limit, and allows exactly the limit", () => {
    const refused = decideSpend(live(1_000, "biz-1", { pointCount: 26 }), empty, caps, guard);
    expect(refused).toMatchObject({ ok: false, reason: "live_test_points", remainingMicroUsd: 25 });
    if (!refused.ok) expect(refused.message).toContain("25 points");
    expect(decideSpend(live(1_000, "biz-1", { pointCount: 25 }), empty, caps, guard)).toEqual({ ok: true });
  });

  it("refuses when the balance could not be read, so an unknown balance is never trusted", () => {
    expect(decideSpend(live(1, "biz-1", { liveBalanceMicroUsd: null }), empty, caps, guard)).toMatchObject({ ok: false, reason: "live_balance_unknown" });
  });

  it("keeps the reserve: a scan is refused if it would take the balance below it, and allowed right up to it", () => {
    expect(decideSpend(live(800_000, "biz-1", { liveBalanceMicroUsd: 1_000_000 }), empty, caps, guard)).toEqual({ ok: true });
    const refused = decideSpend(live(800_001, "biz-1", { liveBalanceMicroUsd: 1_000_000 }), empty, caps, guard);
    expect(refused).toMatchObject({ ok: false, reason: "live_balance_low", remainingMicroUsd: 800_000 });
    if (!refused.ok) expect(refused.message).toContain("$0.20 is kept in reserve");
  });

  it("refuses when the balance is already below the reserve", () => {
    expect(decideSpend(live(1, "biz-1", { liveBalanceMicroUsd: 100_000 }), empty, caps, guard)).toMatchObject({ ok: false, reason: "live_balance_low", remainingMicroUsd: 0 });
  });

  it("checks the guard's fences before the money limits", () => {
    const everything: SpendSnapshot = { subjectMonthMicroUsd: 9e9, platformDayMicroUsd: 9e9, liveTestMicroUsd: 9e9 };
    expect(decideSpend(live(1, "biz-1", { pointCount: 99 }), everything, caps, guard)).toMatchObject({ reason: "live_test_points" });
    expect(decideSpend(live(1, "biz-1", { liveBalanceMicroUsd: 0 }), everything, caps, guard)).toMatchObject({ reason: "live_balance_low" });
  });

  it("never reports a negative remaining amount", () => {
    const over: SpendSnapshot = { ...empty, liveTestMicroUsd: 900_000 };
    expect(decideSpend(live(1), over, caps, guard)).toMatchObject({ remainingMicroUsd: 0 });
  });

  it("refuses an estimate that is not whole micro-dollars", () => {
    expect(() => decideSpend(live(1.5), empty, caps, guard)).toThrow(LocalIntelCoreError);
    expect(() => decideSpend(live(-1), empty, caps, guard)).toThrow(LocalIntelCoreError);
  });
});

describe("readSpendCaps", () => {
  it("uses the approved defaults when nothing is set", () => {
    expect(readSpendCaps({})).toEqual(DEFAULT_SPEND_CAPS);
  });

  it("takes valid amounts from the environment", () => {
    expect(readSpendCaps({ LOCAL_INTEL_MONTHLY_CAP_USD: "5", LOCAL_INTEL_DAILY_CAP_USD: "1.25" })).toEqual({
      monthlyPerSubjectMicroUsd: 5_000_000,
      dailyPlatformMicroUsd: 1_250_000,
    });
  });

  it.each(["", "  ", "abc", "-1", "NaN", "Infinity"])("falls back to the default for %p, never removing a cap", (bad) => {
    expect(readSpendCaps({ LOCAL_INTEL_MONTHLY_CAP_USD: bad, LOCAL_INTEL_DAILY_CAP_USD: bad })).toEqual(DEFAULT_SPEND_CAPS);
  });

  it("allows a cap of zero, which pauses spending", () => {
    expect(readSpendCaps({ LOCAL_INTEL_DAILY_CAP_USD: "0" }).dailyPlatformMicroUsd).toBe(0);
  });
});

describe("readLiveGuard", () => {
  it("needs both a subject list and a positive budget", () => {
    expect(readLiveGuard({})).toBeNull();
    expect(readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a" })).toBeNull();
    expect(readLiveGuard({ LOCAL_INTEL_TEST_BUDGET_USD: "0.80" })).toBeNull();
  });

  it("reads the list, trimming blanks, and the budget in micro-USD", () => {
    const g = readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: " a , b ,, ", LOCAL_INTEL_TEST_BUDGET_USD: "0.80" });
    expect([...(g?.allowedSubjects ?? [])]).toEqual(["a", "b"]);
    expect(g?.testBudgetMicroUsd).toBe(800_000);
  });

  it.each(["0", "-1", "abc", "", "Infinity"])("is null for a budget of %p", (budget) => {
    expect(readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a", LOCAL_INTEL_TEST_BUDGET_USD: budget })).toBeNull();
  });

  it("fills the optional fences with safe defaults", () => {
    const g = readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a", LOCAL_INTEL_TEST_BUDGET_USD: "0.80" });
    expect(g).toMatchObject({ maxPointsPerScan: 25, minBalanceMicroUsd: 200_000, paused: false });
  });

  it("reads the optional fences, and never turns a bad value into 'no limit'", () => {
    const set = readLiveGuard({
      LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a",
      LOCAL_INTEL_TEST_BUDGET_USD: "1",
      LOCAL_INTEL_TEST_MAX_POINTS: "9",
      LOCAL_INTEL_TEST_MIN_BALANCE_USD: "0.5",
      LOCAL_INTEL_LIVE_PAUSED: " TRUE ",
    });
    expect(set).toMatchObject({ maxPointsPerScan: 9, minBalanceMicroUsd: 500_000, paused: true });
    for (const bad of ["", "0", "-5", "abc", "2.5", "Infinity"]) {
      expect(readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a", LOCAL_INTEL_TEST_BUDGET_USD: "1", LOCAL_INTEL_TEST_MAX_POINTS: bad })?.maxPointsPerScan).toBe(25);
    }
    for (const bad of ["abc", "-1", "Infinity"]) {
      expect(readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a", LOCAL_INTEL_TEST_BUDGET_USD: "1", LOCAL_INTEL_TEST_MIN_BALANCE_USD: bad })?.minBalanceMicroUsd).toBe(200_000);
    }
    expect(readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a", LOCAL_INTEL_TEST_BUDGET_USD: "1", LOCAL_INTEL_LIVE_PAUSED: "yes" })?.paused).toBe(false);
  });

  it("allows a reserve of zero when asked", () => {
    expect(readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a", LOCAL_INTEL_TEST_BUDGET_USD: "1", LOCAL_INTEL_TEST_MIN_BALANCE_USD: "0" })?.minBalanceMicroUsd).toBe(0);
  });

  it("is null for a list with only blanks and commas", () => {
    expect(readLiveGuard({ LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: " , ,", LOCAL_INTEL_TEST_BUDGET_USD: "1" })).toBeNull();
  });
});

describe("largestGridWithin", () => {
  it("picks the largest odd grid that fits the point limit, never below the smallest grid", () => {
    expect(largestGridWithin(25, 3)).toBe(5);
    expect(largestGridWithin(24, 3)).toBe(3);
    expect(largestGridWithin(49, 3)).toBe(7);
    expect(largestGridWithin(169, 3)).toBe(13);
    expect(largestGridWithin(1, 3)).toBe(3);
  });
});

describe("decideSpend: the production profile (nothing the owner can trip over)", () => {
  const caps = { monthlyPerSubjectMicroUsd: 2_500_000, dailyPlatformMicroUsd: 25_000_000 };
  // A full 13 x 13 scan costs $1.014, so the account needs more than that: the default here is $5.
  const big = (extra: { pointCount?: number; liveBalanceMicroUsd?: number | null } = {}) =>
    live(1_014_000, "any-business-at-all", { pointCount: 169, liveBalanceMicroUsd: 5_000_000, ...extra });

  it("lets any business make a full 13 x 13 scan with no list, no point limit and no test budget", () => {
    const spentLots: SpendSnapshot = { subjectMonthMicroUsd: 0, platformDayMicroUsd: 0, liveTestMicroUsd: 99_000_000 };
    expect(decideSpend(big(), spentLots, caps, production)).toEqual({ ok: true });
  });

  it("carries on when the balance cannot be read, because the caps still bound the spend", () => {
    expect(decideSpend(big({ liveBalanceMicroUsd: null }), empty, caps, production)).toEqual({ ok: true });
  });

  it("still refuses when the account clearly cannot pay", () => {
    expect(decideSpend(big({ liveBalanceMicroUsd: 500 }), empty, caps, production)).toMatchObject({ ok: false, reason: "live_balance_low" });
  });

  it("keeps the platform's protections: the pause switch and both caps", () => {
    expect(decideSpend(big(), empty, caps, { ...production, paused: true })).toMatchObject({ reason: "live_paused" });
    expect(decideSpend(big(), { ...empty, subjectMonthMicroUsd: 2_000_000 }, caps, production)).toMatchObject({ reason: "monthly_cap" });
    expect(decideSpend(big(), { ...empty, platformDayMicroUsd: 24_500_000 }, caps, production)).toMatchObject({ reason: "daily_cap" });
  });
});

describe("the profile switch", () => {
  const base = { LOCAL_INTEL_LIVE_ALLOWED_SUBJECTS: "a", LOCAL_INTEL_TEST_BUDGET_USD: "0.80" };

  it("is the test profile everywhere except production, and production unless told otherwise", () => {
    expect(testGuardEnabled({})).toBe(true);
    expect(testGuardEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(testGuardEnabled({ NODE_ENV: "test" })).toBe(true);
    expect(testGuardEnabled({ NODE_ENV: "production" })).toBe(false);
  });

  it("can be forced either way, so production can be tried on a laptop and fences kept on a staging server", () => {
    expect(testGuardEnabled({ NODE_ENV: "production", LOCAL_INTEL_TEST_GUARD: "on" })).toBe(true);
    expect(testGuardEnabled({ NODE_ENV: "development", LOCAL_INTEL_TEST_GUARD: " OFF " })).toBe(false);
    expect(testGuardEnabled({ NODE_ENV: "production", LOCAL_INTEL_TEST_GUARD: "maybe" })).toBe(false);
  });

  it("needs nothing configured in production, and still honours the pause and the balance floor", () => {
    expect(readLiveGuard({ NODE_ENV: "production" })).toEqual({
      testMode: false,
      allowedSubjects: null,
      testBudgetMicroUsd: null,
      maxPointsPerScan: null,
      minBalanceMicroUsd: 0,
      requireKnownBalance: false,
      paused: false,
    });
    expect(readLiveGuard({ NODE_ENV: "production", LOCAL_INTEL_LIVE_PAUSED: "true", LOCAL_INTEL_MIN_BALANCE_USD: "5" })).toMatchObject({ paused: true, minBalanceMicroUsd: 5_000_000 });
  });

  it("ignores the test fences in production even if they are set", () => {
    expect(readLiveGuard({ NODE_ENV: "production", ...base, LOCAL_INTEL_TEST_MAX_POINTS: "9" })).toMatchObject({ testMode: false, allowedSubjects: null, maxPointsPerScan: null });
  });

  it("still needs the list and budget in the test profile", () => {
    expect(readLiveGuard({ NODE_ENV: "development" })).toBeNull();
    expect(readLiveGuard({ NODE_ENV: "development", ...base })).toMatchObject({ testMode: true });
    expect(readLiveGuard({ NODE_ENV: "production", LOCAL_INTEL_TEST_GUARD: "on" })).toBeNull();
  });

  it("gives production a workable daily cap by default, and the test profile the small one", () => {
    expect(readSpendCaps({ NODE_ENV: "production" }).dailyPlatformMicroUsd).toBe(PRODUCTION_DAILY_CAP_MICRO_USD);
    expect(readSpendCaps({ NODE_ENV: "development" }).dailyPlatformMicroUsd).toBe(500_000);
    expect(readSpendCaps({ NODE_ENV: "production", LOCAL_INTEL_DAILY_CAP_USD: "3" }).dailyPlatformMicroUsd).toBe(3_000_000);
    expect(readSpendCaps({ NODE_ENV: "production" }).monthlyPerSubjectMicroUsd).toBe(2_500_000);
  });
});
