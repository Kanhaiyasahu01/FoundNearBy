import { CLICK_SHARE_BY_RANK } from "@/server/local-intel/config/scan-settings";
import { CLICK_SHARE_MAX, clickShareImprovement, clickShareOf, clickShareScore } from "@/server/local-intel/core/click-share";
import { unscoredPoint } from "@/server/local-intel/core/score-point";
import { okPoint } from "@tests/helpers/local-intel-fake/fixtures";

describe("clickShareScore (a leading competitor's published table)", () => {
  it.each([
    [1, 30],
    [2, 20],
    [3, 15],
    [4, 10],
    [5, 8],
    [6, 6],
    [7, 4],
    [8, 3],
    [9, 2],
    [10, 2],
    [11, 1],
    [12, 0.9],
    [13, 0.8],
    [14, 0.7],
    [15, 0.6],
    [16, 0.5],
    [17, 0.4],
    [18, 0.3],
    [19, 0.2],
    [20, 0.1],
  ])("gives rank %i %p points", (rank, points) => {
    expect(clickShareScore(rank)).toBe(points);
  });

  it("never rises as the rank gets worse, and the table covers exactly the top 20", () => {
    expect(CLICK_SHARE_BY_RANK).toHaveLength(20);
    for (let i = 1; i < CLICK_SHARE_BY_RANK.length; i++) expect(CLICK_SHARE_BY_RANK[i]).toBeLessThanOrEqual(CLICK_SHARE_BY_RANK[i - 1]);
    expect(CLICK_SHARE_MAX).toBe(30);
  });

  it("gives nothing for a business that is not found, ranks below the table, or has no usable rank", () => {
    for (const rank of [null, 21, 100, 0, -1, 1.5, Number.NaN]) expect(clickShareScore(rank)).toBe(0);
  });
});

describe("clickShareOf", () => {
  it("reproduces a leading competitor's worked example: ranks 10, 15, 20 add up to 2.7 points, and 5, 10, 18 to 10.3", () => {
    expect(clickShareOf([okPoint(10), okPoint(15), okPoint(20)]).total).toBe(2.7);
    expect(clickShareOf([okPoint(5), okPoint(10), okPoint(18)]).total).toBe(10.3);
  });

  it("counts a point not found as nothing, and averages over the points that have an answer", () => {
    const share = clickShareOf([okPoint(1), okPoint(null), okPoint(3), okPoint(null)]);
    expect(share).toMatchObject({ scored: 4, total: 45, mean: 11.25 });
  });

  it("leaves out a point that is waiting, failed or unavailable, instead of counting it as zero", () => {
    const share = clickShareOf([okPoint(2), unscoredPoint("failed"), unscoredPoint("pending"), unscoredPoint("unavailable")]);
    expect(share).toMatchObject({ scored: 1, total: 20, mean: 20 });
  });

  it("says nothing when nothing was scored, never zero", () => {
    expect(clickShareOf([])).toEqual({ scored: 0, total: 0, mean: null, shareOfVoice: null });
    expect(clickShareOf([unscoredPoint("pending")]).mean).toBeNull();
  });

  it("gives a share of the most the grid could earn: rank 1 everywhere is 100, rank 3 everywhere is 50, never found is 0", () => {
    expect(clickShareOf([okPoint(1), okPoint(1)]).shareOfVoice).toBe(100);
    expect(clickShareOf([okPoint(3), okPoint(3)]).shareOfVoice).toBe(50);
    expect(clickShareOf([okPoint(null), okPoint(null)]).shareOfVoice).toBe(0);
  });
});

describe("clickShareImprovement", () => {
  const share = (...ranks: Array<number | null>) => clickShareOf(ranks.map((r) => okPoint(r)));

  it("is the change in click share as a percentage of where the business started", () => {
    // a leading competitor's example: 2.7 to 10.3 is 7.6 more points, 281.48% of the start.
    expect(clickShareImprovement(share(10, 15, 20), share(5, 10, 18))).toBe(281.48);
  });

  it("is the same whether the points are added or averaged, when the grids match", () => {
    expect(clickShareImprovement(share(12, 12), share(1, 1))).toBeCloseTo(((30 - 0.9) / 0.9) * 100, 1);
  });

  it("is negative when the business lost ground, and zero when nothing changed", () => {
    expect(clickShareImprovement(share(1, 1), share(10, 10))).toBe(-93.33);
    expect(clickShareImprovement(share(4, 4), share(4, 4))).toBe(0);
  });

  it("has no percentage when the business started with no click share, because a percentage of nothing says nothing", () => {
    expect(clickShareImprovement(share(null, null), share(3, 3))).toBeNull();
  });

  it("has no percentage when either scan has no answers", () => {
    expect(clickShareImprovement(clickShareOf([]), share(3))).toBeNull();
    expect(clickShareImprovement(share(3), clickShareOf([]))).toBeNull();
  });

  it("is fair to a partial scan: a failed point does not count as a loss", () => {
    const full = share(5, 5);
    const partial = clickShareOf([okPoint(5), unscoredPoint("failed")]);
    expect(clickShareImprovement(full, partial)).toBe(0);
  });
});
