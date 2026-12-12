import {
  buildCompetitorTable,
  rankCompetitorsAcrossKeywords,
  topCompetitors,
} from "@/server/local-intel/core/competitors";
import { unscoredPoint } from "@/server/local-intel/core/score-point";
import { okPoint, sighting } from "@tests/helpers/local-intel-fake/fixtures";

/** Four points: the subject ranks 2, is missing, ranks 1, and one point is still pending (and must be ignored). */
const points = [
  okPoint(2, [sighting("A", 1), sighting("B", 3)]),
  okPoint(null, [sighting("A", 1, { rating: 4.5, reviewCount: 200 }), sighting("B", 2), sighting("C", 5)]),
  okPoint(1, [sighting("A", 2)]),
  { ...unscoredPoint("pending"), sightings: [sighting("D", 1)] },
];

describe("buildCompetitorTable", () => {
  const table = buildCompetitorTable(points);

  it("orders by how often a business outranks the subject, then appearances, then average rank", () => {
    expect(table.map((r) => r.placeId)).toEqual(["A", "B", "C"]);
  });

  it("counts a point where the subject is not found as beaten", () => {
    const [a, b, c] = table;
    expect(a.beatsSubjectAt).toBe(2); // above us at point 1, and at point 2 where we are missing; not at point 3
    expect(b.beatsSubjectAt).toBe(1);
    expect(c.beatsSubjectAt).toBe(1);
  });

  it("computes appearances, average and best rank, and the share of scored points", () => {
    expect(table[0]).toMatchObject({ appearances: 3, averageRank: 1.33, bestRank: 1, beatsSubjectShare: 0.67 });
    expect(table[1]).toMatchObject({ appearances: 2, averageRank: 2.5, bestRank: 2, beatsSubjectShare: 0.33 });
  });

  it("ignores points that are not scored", () => {
    expect(table.some((r) => r.placeId === "D")).toBe(false);
  });

  it("takes the first non-empty detail in point order", () => {
    expect(table[0].rating).toBe(4.5);
    expect(table[0].reviewCount).toBe(200);
    expect(table[1].rating).toBeNull();
  });

  it("returns nothing for no points and never divides by zero", () => {
    expect(buildCompetitorTable([])).toEqual([]);
    expect(buildCompetitorTable([unscoredPoint("failed")])).toEqual([]);
  });

  it("breaks full ties by place id, whatever order the input comes in", () => {
    const x = buildCompetitorTable([okPoint(5, [sighting("z", 1), sighting("m", 1)])]);
    const y = buildCompetitorTable([okPoint(5, [sighting("m", 1), sighting("z", 1)])]);
    expect(x.map((r) => r.placeId)).toEqual(["m", "z"]);
    expect(y.map((r) => r.placeId)).toEqual(x.map((r) => r.placeId));
  });

  it("does not credit a business that ranks below the subject", () => {
    const t = buildCompetitorTable([okPoint(1, [sighting("low", 2)])]);
    expect(t[0].beatsSubjectAt).toBe(0);
  });
});

describe("topCompetitors", () => {
  const table = buildCompetitorTable(points);

  it("takes the first rows, and copes with odd counts", () => {
    expect(topCompetitors(table, 2).map((r) => r.placeId)).toEqual(["A", "B"]);
    expect(topCompetitors(table, 0)).toEqual([]);
    expect(topCompetitors(table, -3)).toEqual([]);
    expect(topCompetitors(table, 99)).toHaveLength(3);
    expect(topCompetitors(table, 1.9)).toHaveLength(1);
  });
});

describe("rankCompetitorsAcrossKeywords", () => {
  it("picks the business that outranks the subject most across all keywords", () => {
    const k1 = buildCompetitorTable([okPoint(5, [sighting("A", 1), sighting("B", 2)])]);
    const k2 = buildCompetitorTable([okPoint(5, [sighting("B", 1), sighting("C", 2)]), okPoint(5, [sighting("B", 1)])]);
    expect(rankCompetitorsAcrossKeywords([k1, k2], 2)).toEqual(["B", "A"]);
    expect(rankCompetitorsAcrossKeywords([k1, k2], 0)).toEqual([]);
    expect(rankCompetitorsAcrossKeywords([], 5)).toEqual([]);
  });
});
