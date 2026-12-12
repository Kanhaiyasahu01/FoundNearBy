import { LIMIT_CEILINGS, STANDARD_DEFAULT_LIMITS, type LiveGuard } from "@/server/local-intel";
import { limitsForProfile } from "@/server/local-intel-app/profile-limits";

const testGuard: LiveGuard = {
  testMode: true,
  allowedSubjects: new Set(["b"]),
  testBudgetMicroUsd: 800_000,
  maxPointsPerScan: 25,
  minBalanceMicroUsd: 200_000,
  requireKnownBalance: true,
  paused: false,
};
const productionGuard: LiveGuard = { ...testGuard, testMode: false, allowedSubjects: null, testBudgetMicroUsd: null, maxPointsPerScan: null, minBalanceMicroUsd: 0, requireKnownBalance: false };

describe("limitsForProfile", () => {
  it("is exactly the plan's a leading competitor-level limits for the sandbox and for production", () => {
    expect(limitsForProfile(null)).toEqual(STANDARD_DEFAULT_LIMITS);
    expect(limitsForProfile(productionGuard)).toEqual(STANDARD_DEFAULT_LIMITS);
  });

  it("holds the grid to the test point limit and allows more real scans per keyword while testing", () => {
    const limits = limitsForProfile(testGuard);
    expect(limits.gridSize).toBe(5);
    expect(limits.scansPerMonth).toBe(LIMIT_CEILINGS.scansPerMonth);
    expect(limits.keywordsPerSubject).toBe(STANDARD_DEFAULT_LIMITS.keywordsPerSubject);
  });

  it("follows the configured point limit", () => {
    expect(limitsForProfile({ ...testGuard, maxPointsPerScan: 9 }).gridSize).toBe(3);
    expect(limitsForProfile({ ...testGuard, maxPointsPerScan: 49 }).gridSize).toBe(7);
  });
});
