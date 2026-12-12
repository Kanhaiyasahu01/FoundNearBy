import { LocalIntelCoreError } from "@/server/local-intel/core/errors";
import { scorePoint, unscoredPoint } from "@/server/local-intel/core/score-point";
import { MARKETS, item } from "@tests/helpers/local-intel-fake/fixtures";

describe.each(MARKETS)("scorePoint in $country", ({ subjectPlaceId }) => {
  it("finds the subject by place id and lists the others by rank", () => {
    const { outcome, skipped } = scorePoint(
      [item(1, "a"), item(2, "b"), item(3, subjectPlaceId), item(4, "c")],
      subjectPlaceId,
    );
    expect(outcome.state).toBe("ok");
    expect(outcome.rank).toBe(3);
    expect(outcome.sightings.map((s) => [s.placeId, s.rank])).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 4],
    ]);
    expect(skipped).toEqual({ noPlaceId: 0, invalidPosition: 0, beyondDepth: 0 });
  });

  it("stores null, not a rank, when the subject is not in the results", () => {
    const { outcome } = scorePoint([item(1, "a"), item(2, "b")], subjectPlaceId);
    expect(outcome.state).toBe("ok");
    expect(outcome.rank).toBeNull();
  });

  it("never matches by name: a look-alike title with another place id is just a competitor", () => {
    const lookAlike = item(1, "other-id", { title: "Business place-subject" });
    const { outcome } = scorePoint([lookAlike], subjectPlaceId);
    expect(outcome.rank).toBeNull();
    expect(outcome.sightings).toHaveLength(1);
  });
});

describe("scorePoint hygiene", () => {
  it("skips and counts results without a place id", () => {
    const { outcome, skipped } = scorePoint([item(1, null), item(2, "  "), item(3, "a")], "me");
    expect(outcome.sightings.map((s) => s.placeId)).toEqual(["a"]);
    expect(skipped.noPlaceId).toBe(2);
  });

  it("skips and counts bad positions and positions beyond the depth", () => {
    const { outcome, skipped } = scorePoint([item(0, "a"), item(2.5, "b"), item(-1, "c"), item(21, "d"), item(20, "e")], "me");
    expect(outcome.sightings.map((s) => s.placeId)).toEqual(["e"]);
    expect(skipped).toEqual({ noPlaceId: 0, invalidPosition: 3, beyondDepth: 1 });
  });

  it("uses the depth it is given", () => {
    const { outcome, skipped } = scorePoint([item(3, "a"), item(6, "b")], "me", 5);
    expect(outcome.sightings.map((s) => s.placeId)).toEqual(["a"]);
    expect(skipped.beyondDepth).toBe(1);
  });

  it("keeps the best position of a business listed twice, subject included", () => {
    const { outcome } = scorePoint([item(5, "a"), item(2, "a"), item(9, "me"), item(4, "me")], "me");
    expect(outcome.sightings).toHaveLength(1);
    expect(outcome.sightings[0].rank).toBe(2);
    expect(outcome.rank).toBe(4);
  });

  it("breaks rank ties by place id so the order never depends on input order", () => {
    const one = scorePoint([item(1, "b"), item(1, "a")], "me").outcome.sightings.map((s) => s.placeId);
    const two = scorePoint([item(1, "a"), item(1, "b")], "me").outcome.sightings.map((s) => s.placeId);
    expect(one).toEqual(["a", "b"]);
    expect(two).toEqual(one);
  });

  it("refuses to score without a subject place id", () => {
    expect(() => scorePoint([item(1, "a")], "")).toThrow(LocalIntelCoreError);
    expect(() => scorePoint([item(1, "a")], "   ")).toThrow(LocalIntelCoreError);
  });

  it("carries competitor details through", () => {
    const { outcome } = scorePoint(
      [item(1, "a", { rating: 4.6, reviewCount: 120, category: "Plumber", additionalCategories: ["Emergency plumber"], address: "1 Main St" })],
      "me",
    );
    expect(outcome.sightings[0]).toMatchObject({ rating: 4.6, reviewCount: 120, category: "Plumber", address: "1 Main St" });
  });
});

describe("unscoredPoint", () => {
  it("has no rank and no sightings, and is not 'ok'", () => {
    expect(unscoredPoint("pending")).toEqual({ state: "pending", rank: null, sightings: [] });
    expect(unscoredPoint("unavailable").state).toBe("unavailable");
  });
});
