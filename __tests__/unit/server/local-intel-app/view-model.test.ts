import type { PointRecord, Sighting } from "@/server/local-intel";
import {
  areaNameOf,
  buildCompetitorViews,
  buildGridCells,
  describeRankChange,
  explainNotComparable,
  formatImprovement,
  googleMapsPlaceUrl,
  parsePointParam,
  runSignature,
  shortRankMove,
  sightingsAtPoint,
  summarizeRunPoints,
} from "@/server/local-intel-app/view-model";

const sighting = (placeId: string, rank: number, extra: Partial<Sighting> = {}): Sighting => ({
  placeId,
  rank,
  title: null,
  address: null,
  rating: null,
  reviewCount: null,
  category: null,
  additionalCategories: [],
  ...extra,
});

function point(row: number, col: number, over: Partial<PointRecord> = {}): PointRecord {
  return {
    id: `p${row}${col}`,
    row,
    col,
    lat: 0,
    lng: 0,
    correlationKey: `r:k:${row}:${col}`,
    taskRef: "t",
    submission: "submitted",
    state: "ok",
    rank: null,
    sightings: [],
    note: null,
    ...over,
  };
}

describe("buildGridCells", () => {
  const points = [
    point(0, 0, { rank: 2 }),
    point(0, 1, { rank: 7 }),
    point(1, 0, { rank: 15 }),
    point(1, 1, { rank: null }),
  ];
  const cells = buildGridCells(points, 2);

  it("lays the points out by row and column", () => {
    expect(cells).toHaveLength(2);
    expect(cells[0].map((c) => c.col)).toEqual([0, 1]);
    expect(cells[1].map((c) => c.row)).toEqual([1, 1]);
  });

  it("colours by rank band and prints the rank, or 20+ for not found in the top 20", () => {
    expect(cells[0].map((c) => [c.band, c.label])).toEqual([["top", "2"], ["good", "7"]]);
    expect(cells[0][0]).toMatchObject({ lat: 0, lng: 0 });
    expect(cells[1].map((c) => [c.band, c.label])).toEqual([["deep", "15"], ["not_found", "20+"]]);
  });

  it("describes each square in words, including the position", () => {
    expect(cells[0][0].description).toBe("Row 1, column 1: ranked in the top 3 (position 2)");
    expect(cells[1][1].description).toBe("Row 2, column 2: not found in the top 20");
  });

  it("keeps points without an answer different from not found", () => {
    const mixed = buildGridCells([point(0, 0, { state: "pending" }), point(0, 1, { state: "failed" }), point(1, 0, { state: "unavailable" }), point(1, 1)], 2);
    expect(mixed.flat().map((c) => [c.band, c.label])).toEqual([["pending", "…"], ["failed", "!"], ["unavailable", "!"], ["not_found", "20+"]]);
  });

  it("copes with points arriving in any order", () => {
    const shuffled = buildGridCells([point(1, 1), point(0, 1), point(1, 0), point(0, 0)], 2);
    expect(shuffled.flat().map((c) => `${c.row}${c.col}`)).toEqual(["00", "01", "10", "11"]);
  });
});

describe("summarizeRunPoints", () => {
  it("counts only points with an answer", () => {
    const s = summarizeRunPoints([point(0, 0, { rank: 1 }), point(0, 1, { state: "failed" }), point(1, 0, { rank: null })]);
    expect(s).toMatchObject({ total: 3, scored: 2, failed: 1, complete: false, averageRank: 11, foundShare: 0.5 });
  });
});

describe("buildCompetitorViews", () => {
  const points = [
    point(0, 0, { rank: 2, sightings: [sighting("rival-aaaaaa", 1, { title: "Rival A", rating: 4.5, reviewCount: 10 }), sighting("rival-bbbbbb", 3)] }),
    point(0, 1, { rank: null, sightings: [sighting("rival-aaaaaa", 1), sighting("rival-bbbbbb", 2)] }),
    point(1, 0, { rank: 1, sightings: [sighting("rival-aaaaaa", 2)] }),
    point(1, 1, { state: "failed", sightings: [sighting("rival-cccccc", 1)] }),
  ];

  it("lists the businesses that outrank the subject most often, with counts out of the scored points", () => {
    const views = buildCompetitorViews(points, 3);
    expect(views.map((v) => v.placeId)).toEqual(["rival-aaaaaa", "rival-bbbbbb"]);
    expect(views[0]).toMatchObject({ name: "Rival A", shortId: "aaaaaa", beatsYouAt: 2, scoredPoints: 3, appearances: 3, rating: 4.5, reviewCount: 10 });
    expect(views[1]).toMatchObject({ name: null, beatsYouAt: 1 });
  });

  it("limits the list to the number shown", () => {
    expect(buildCompetitorViews(points, 1)).toHaveLength(1);
  });

  it("returns nothing when there are no points", () => {
    expect(buildCompetitorViews([], 3)).toEqual([]);
  });
});

describe("drill-down helpers", () => {
  it("returns who ranks at a point, or nothing for an unknown one", () => {
    const p = [point(0, 0, { sightings: [sighting("x", 1)] })];
    expect(sightingsAtPoint(p, 0, 0)).toHaveLength(1);
    expect(sightingsAtPoint(p, 3, 3)).toEqual([]);
  });

  it.each([
    ["0-0", 3, { row: 0, col: 0 }],
    ["2-1", 3, { row: 2, col: 1 }],
    ["3-0", 3, null],
    ["0-9", 3, null],
    ["a-b", 3, null],
    ["1", 3, null],
    ["1-2-3", 3, null],
    ["", 3, null],
    [undefined, 3, null],
  ])("reads the point parameter %p", (text, size, expected) => {
    expect(parsePointParam(text, size)).toEqual(expected);
  });
});

describe("describeRankChange", () => {
  it("says how far the business moved, in plain words, for whichever earlier scan is named", () => {
    expect(describeRankChange(-3.25, "the first scan")).toBe("Your average position improved by 3.25 places since the first scan.");
    expect(describeRankChange(-1, "the previous scan")).toBe("Your average position improved by 1 place since the previous scan.");
    expect(describeRankChange(2, "the first scan")).toBe("Your average position is 2 places lower than at the first scan.");
    expect(describeRankChange(1, "the first scan")).toBe("Your average position is 1 place lower than at the first scan.");
    expect(describeRankChange(0, "the previous scan")).toBe("Your average position has not changed since the previous scan.");
  });

  it("says it could not compare when there is no number", () => {
    expect(describeRankChange(null, "the first scan")).toBe("The average position could not be compared.");
  });
});

describe("formatImprovement", () => {
  it("writes a signed percentage with one decimal and thousands separators, as a leading competitor's reports do", () => {
    expect(formatImprovement(281.48)).toBe("+281.5%");
    expect(formatImprovement(10_062.72)).toBe("+10,062.7%");
    expect(formatImprovement(-93.33)).toBe("-93.3%");
    expect(formatImprovement(0.04)).toBe("0%");
    expect(formatImprovement(0)).toBe("0%");
  });

  it("shows nothing, never a made-up figure, when there is no percentage", () => {
    expect(formatImprovement(null)).toBeNull();
    expect(formatImprovement(Number.NaN)).toBeNull();
    expect(formatImprovement(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("shortRankMove", () => {
  it("shows an arrow and how far the average moved, naming what it is compared with", () => {
    expect(shortRankMove(-8, "last scan")).toBe("↑ 8 places better than last scan");
    expect(shortRankMove(-1, "last scan")).toBe("↑ 1 place better than last scan");
    expect(shortRankMove(2.5, "your first scan")).toBe("↓ 2.5 places worse than your first scan");
    expect(shortRankMove(0, "last scan")).toBe("→ Same as last scan");
  });

  it("says nothing when there is nothing to compare, instead of guessing", () => {
    expect(shortRankMove(null, "last scan")).toBeNull();
    expect(shortRankMove(undefined, "last scan")).toBeNull();
  });
});

describe("explainNotComparable", () => {
  it("gives a plain reason for each cause, naming the earlier scan", () => {
    expect(explainNotComparable("different_settings", "the previous scan")).toContain("since the previous scan");
    expect(explainNotComparable("different_method")).toContain("since the first scan");
    expect(explainNotComparable("different_data_source", "the previous scan")).toBe("The previous scan used different data, so the two cannot be compared.");
    expect(explainNotComparable("not_scored")).toContain("no finished points");
  });

  it("never returns a blank for a reason it does not know", () => {
    expect(explainNotComparable("something_new")).toBe("These two scans cannot be compared.");
  });
});

describe("runSignature", () => {
  it("keeps only what makes two scans comparable", () => {
    const run = { gridSize: 5, radiusM: 3000, centerLat: 1, centerLng: 2, methodologyVersion: 1, dataSource: "live", keyword: "ignored", id: "x" } as unknown as Parameters<typeof runSignature>[0];
    expect(runSignature(run)).toEqual({ gridSize: 5, radiusM: 3000, centerLat: 1, centerLng: 2, methodologyVersion: 1, dataSource: "live" });
  });
});

describe("areaNameOf", () => {
  it("prefers the locality, then the city, and trims them", () => {
    expect(areaNameOf({ locality: " Jogipur ", city: "Bilaspur" })).toBe("Jogipur");
    expect(areaNameOf({ locality: null, city: "Bilaspur" })).toBe("Bilaspur");
    expect(areaNameOf({ city: " Bilaspur " })).toBe("Bilaspur");
  });

  it("gives nothing, never a blank label, when neither is known", () => {
    expect(areaNameOf({ locality: "  ", city: "" })).toBeNull();
    expect(areaNameOf(null)).toBeNull();
    expect(areaNameOf(undefined)).toBeNull();
  });
});

describe("googleMapsPlaceUrl", () => {
  it("builds the official Google Maps link for a place id", () => {
    expect(googleMapsPlaceUrl("ChIJ4-xf3CIFKDoR9E_304gtLrw")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Google&query_place_id=ChIJ4-xf3CIFKDoR9E_304gtLrw",
    );
  });

  it("escapes anything unusual so a bad id cannot add to the link", () => {
    const url = googleMapsPlaceUrl("a&b=c#d");
    expect(url).toContain("query_place_id=a%26b%3Dc%23d");
    expect(new URL(url).hostname).toBe("www.google.com");
  });

  it("is attached to every competitor row", () => {
    const rows = buildCompetitorViews([point(0, 0, { rank: 2, sightings: [sighting("rival-1", 1)] })], 3);
    expect(rows[0].mapsUrl).toBe(googleMapsPlaceUrl("rival-1"));
  });
});
