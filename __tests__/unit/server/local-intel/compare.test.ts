import { compareRuns, type ComparableRun, type RunSignature } from "@/server/local-intel/core/compare";
import type { RunSummary } from "@/server/local-intel/core/rank-metrics";

const signature: RunSignature = { gridSize: 5, radiusM: 5_000, centerLat: 21.9, centerLng: 82.1, methodologyVersion: 1, dataSource: "live" };
const summary = (over: Partial<RunSummary> = {}): RunSummary => ({
  total: 25,
  scored: 25,
  pending: 0,
  failed: 0,
  unavailable: 0,
  complete: true,
  averageRank: 8,
  topShare: 0.2,
  foundShare: 0.6,
  ...over,
});
const run = (sig: Partial<RunSignature> = {}, sum: Partial<RunSummary> = {}): ComparableRun => ({ signature: { ...signature, ...sig }, summary: summary(sum) });

describe("compareRuns", () => {
  it("reports how the average position, top share and found share moved (negative rank change is better)", () => {
    const result = compareRuns(run({}, { averageRank: 9.5, topShare: 0.1, foundShare: 0.5 }), run({}, { averageRank: 6.25, topShare: 0.32, foundShare: 0.8 }));
    expect(result).toEqual({ comparable: true, averageRankChange: -3.25, topShareChange: 0.22, foundShareChange: 0.3 });
  });

  it("shows no change as zero, not as missing", () => {
    expect(compareRuns(run(), run())).toMatchObject({ comparable: true, averageRankChange: 0, topShareChange: 0 });
  });

  it("never compares sandbox with live", () => {
    expect(compareRuns(run({ dataSource: "sandbox" }), run({ dataSource: "live" }))).toEqual({ comparable: false, reason: "different_data_source" });
  });

  it.each([
    ["a different grid", { gridSize: 7 }],
    ["a different area", { radiusM: 1_000 }],
    ["a different centre", { centerLat: 22.5 }],
    ["a different centre east-west", { centerLng: 83 }],
  ])("refuses %s, because the difference would mean nothing", (_name, change) => {
    expect(compareRuns(run(), run(change))).toEqual({ comparable: false, reason: "different_settings" });
  });

  it("treats the same centre as the same even with float noise", () => {
    expect(compareRuns(run(), run({ centerLat: 21.9000000001 })).comparable).toBe(true);
  });

  it("refuses scans made with a different formula version", () => {
    expect(compareRuns(run(), run({ methodologyVersion: 2 }))).toEqual({ comparable: false, reason: "different_method" });
  });

  it("refuses when either scan scored nothing", () => {
    expect(compareRuns(run({}, { scored: 0, averageRank: null }), run())).toEqual({ comparable: false, reason: "not_scored" });
    expect(compareRuns(run(), run({}, { scored: 0, averageRank: null }))).toEqual({ comparable: false, reason: "not_scored" });
  });

  it("leaves a change unknown when one side has no value for it", () => {
    const result = compareRuns(run({}, { topShare: null }), run());
    expect(result).toMatchObject({ comparable: true, topShareChange: null });
  });
});
