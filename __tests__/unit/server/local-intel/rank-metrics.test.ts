import { MAPS_SCAN } from "@/server/local-intel/config/scan-settings";
import { averageRank, averageRankBand, foundShare, rankBand, summarizePoints, topShare } from "@/server/local-intel/core/rank-metrics";
import { unscoredPoint } from "@/server/local-intel/core/score-point";
import { okPoint } from "@tests/helpers/local-intel-fake/fixtures";

describe("averageRank", () => {
  it("counts a point not found as one worse than the depth", () => {
    expect(MAPS_SCAN.notFoundRank).toBe(MAPS_SCAN.depth + 1);
    expect(averageRank([okPoint(1), okPoint(null), okPoint(3)])).toBe(8.33);
  });

  it("is null with nothing scored, not zero", () => {
    expect(averageRank([])).toBeNull();
    expect(averageRank([unscoredPoint("pending"), unscoredPoint("failed")])).toBeNull();
  });

  it("scores a grid that is never found worse than one found at the very edge", () => {
    const neverFound = averageRank([okPoint(null), okPoint(null)]) ?? 0;
    const foundAtEdge = averageRank([okPoint(MAPS_SCAN.depth), okPoint(MAPS_SCAN.depth)]) ?? 0;
    expect(neverFound).toBeGreaterThan(foundAtEdge);
    expect(averageRank([okPoint(null)])).toBe(MAPS_SCAN.notFoundRank);
  });

  it("takes the not-found stand-in as a parameter", () => {
    expect(averageRank([okPoint(null), okPoint(1)], 11)).toBe(6);
  });
});

describe("topShare and foundShare", () => {
  const points = [okPoint(1), okPoint(3), okPoint(4), okPoint(null)];

  it("counts the top band and the found points over scored points", () => {
    expect(topShare(points)).toBe(0.5);
    expect(foundShare(points)).toBe(0.75);
  });

  it("takes the top cutoff as a parameter", () => {
    expect(topShare(points, 1)).toBe(0.25);
  });

  it("is null with nothing scored", () => {
    expect(topShare([])).toBeNull();
    expect(foundShare([unscoredPoint("unavailable")])).toBeNull();
  });
});

describe("summarizePoints", () => {
  it("excludes pending, failed and unavailable points and reports them as missing", () => {
    const s = summarizePoints([okPoint(2), unscoredPoint("pending"), unscoredPoint("failed"), unscoredPoint("unavailable")]);
    expect(s).toMatchObject({ total: 4, scored: 1, pending: 1, failed: 1, unavailable: 1, complete: false, averageRank: 2 });
  });

  it("is complete only when every point is scored", () => {
    expect(summarizePoints([okPoint(1), okPoint(null)]).complete).toBe(true);
    expect(summarizePoints([]).complete).toBe(false);
  });

  it("returns empty numbers for an empty grid", () => {
    expect(summarizePoints([])).toMatchObject({ total: 0, scored: 0, averageRank: null, topShare: null, foundShare: null });
  });
});

describe("averageRankBand", () => {
  it.each([
    [1, "top"],
    [2.67, "top"],
    [3, "top"],
    [3.01, "good"],
    [10, "good"],
    [10.01, "deep"],
    [13.44, "deep"],
    [20, "deep"],
    [20.01, "not_found"],
    [21, "not_found"],
  ])("puts an average of %p in the %s band, the same thresholds as one pin", (average, band) => {
    expect(averageRankBand(average)).toBe(band);
  });

  it("has no band when there is no average", () => {
    expect(averageRankBand(null)).toBeNull();
  });

  it("agrees with the pins: a whole rank gives the same band as a point with that rank", () => {
    for (const rank of [1, 3, 4, 10, 11, 20]) expect(averageRankBand(rank)).toBe(rankBand(okPoint(rank)));
  });
});

describe("rankBand", () => {
  it.each([
    [1, "top"],
    [3, "top"],
    [4, "good"],
    [10, "good"],
    [11, "deep"],
    [20, "deep"],
  ] as const)("rank %s is %s", (rank, band) => {
    expect(rankBand(okPoint(rank))).toBe(band);
  });

  it("keeps not found, pending, failed and unavailable as different answers", () => {
    expect(rankBand(okPoint(null))).toBe("not_found");
    expect(rankBand(unscoredPoint("pending"))).toBe("pending");
    expect(rankBand(unscoredPoint("failed"))).toBe("failed");
    expect(rankBand(unscoredPoint("unavailable"))).toBe("unavailable");
  });
});
