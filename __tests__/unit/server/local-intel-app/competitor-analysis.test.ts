import { analyzeCompetitors } from "@/server/local-intel-app/competitor-analysis";
import type { CompetitorView } from "@/server/local-intel-app/view-model";

const rival = (name: string, rating: number | null, reviewCount: number | null, beatsYouAt = 10): CompetitorView => ({
  placeId: name,
  mapsUrl: "https://example.com",
  name,
  shortId: name,
  beatsYouAt,
  scoredPoints: 25,
  appearances: 25,
  averageRank: 2,
  bestRank: 1,
  rating,
  reviewCount,
  category: "Dental clinic",
});
const own = { rating: 4.0, reviewCount: 20, unanswered: 2, category: "Dentist" };

describe("competitor analysis", () => {
  it("compares with the middle of the top three and lists what to do", () => {
    const result = analyzeCompetitors(own, [rival("A", 4.6, 200), rival("B", 4.4, 100), rival("C", 4.2, 50), rival("D", 5, 9000)])!;
    expect(result.rivals.map((r) => r.name)).toEqual(["A", "B", "C"]);
    expect(result.typical).toEqual({ rating: 4.4, reviewCount: 100 });
    expect(result.steps.map((s) => s.id)).toEqual(["reviews", "rating", "replies", "category", "visibility"]);
    expect(result.steps[0]!.why).toContain("100 reviews. You have 20.");
  });

  it("asks for nothing the numbers do not show", () => {
    const result = analyzeCompetitors({ rating: 4.9, reviewCount: 500, unanswered: 0, category: "Dental clinic" }, [rival("A", null, null)])!;
    expect(result.typical).toEqual({ rating: null, reviewCount: null });
    expect(result.steps.map((s) => s.id)).toEqual(["visibility"]);
  });

  it("says nothing when nobody outranks the business", () => {
    expect(analyzeCompetitors(own, [rival("A", 4.6, 200, 0)])).toBeNull();
    expect(analyzeCompetitors(own, [])).toBeNull();
  });
});
