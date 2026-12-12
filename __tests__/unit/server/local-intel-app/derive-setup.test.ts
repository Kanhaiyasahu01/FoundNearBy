import { STANDARD_DEFAULT_LIMITS, RADIUS_PRESETS_M } from "@/server/local-intel";
import { AUTO_KEYWORD_COUNT, deriveKeywords, deriveSetup, primaryLanguage, type GoogleFacts } from "@/server/local-intel-app/derive-setup";

const google: GoogleFacts = { placeId: "ChIJ4-xf3CIFKDoR9E_304gtLrw", latlng: { lat: 22.285, lng: 82.079 }, languageCode: "en-GB", regionCode: "IN" };
const limits = STANDARD_DEFAULT_LIMITS;

describe("primaryLanguage", () => {
  it.each([
    ["en-GB", "en"],
    ["en_US", "en"],
    ["HI", "hi"],
    ["hi-IN", "hi"],
    ["es", "es"],
  ])("reduces %p to %p", (code, expected) => {
    expect(primaryLanguage(code)).toBe(expected);
  });

  it.each(["zh-CN", "xx", "", "  ", null, undefined])("is null for a language the module does not offer: %p", (code) => {
    expect(primaryLanguage(code)).toBeNull();
  });
});

describe("deriveKeywords", () => {
  it("builds keywords only from the category and the city", () => {
    expect(deriveKeywords({ category: "Pharmacy", city: "Bilaspur", max: 3 })).toEqual(["pharmacy near me", "pharmacy in bilaspur", "pharmacy"]);
  });

  it("limits the count, and leaves out the city keyword when there is no city", () => {
    expect(deriveKeywords({ category: "Pharmacy", city: "Bilaspur", max: 2 })).toEqual(["pharmacy near me", "pharmacy in bilaspur"]);
    expect(deriveKeywords({ category: "Pharmacy", city: null, max: 3 })).toEqual(["pharmacy near me", "pharmacy"]);
  });

  it("tidies spaces and case, and never repeats a keyword", () => {
    expect(deriveKeywords({ category: "  Internet   Cafe ", city: " Chherka  Bandha ", max: 5 })).toEqual([
      "internet cafe near me",
      "internet cafe in chherka bandha",
      "internet cafe",
    ]);
  });

  it("returns nothing without a category, never an invented word", () => {
    expect(deriveKeywords({ category: "", city: "Pune", max: 3 })).toEqual([]);
    expect(deriveKeywords({ category: null, city: "Pune", max: 3 })).toEqual([]);
    expect(deriveKeywords({ category: "Pharmacy", city: "Pune", max: 0 })).toEqual([]);
  });

  it("drops a keyword that is too long to send", () => {
    expect(deriveKeywords({ category: "x".repeat(90), city: "Pune", max: 3 })).toEqual([]);
  });
});

describe("deriveSetup", () => {
  it("builds the whole setup from Google's facts and the business's own category and city", () => {
    const result = deriveSetup({ google, category: "Pharmacy", city: "Bilaspur", limits });
    expect(result).toEqual({
      ok: true,
      value: {
        placeId: "ChIJ4-xf3CIFKDoR9E_304gtLrw",
        lat: 22.285,
        lng: 82.079,
        countryIso: "IN",
        languageCode: "en",
        keywords: ["pharmacy near me", "pharmacy in bilaspur", "pharmacy"],
        gridSize: limits.gridSize,
        radiusM: RADIUS_PRESETS_M.city,
      },
    });
  });

  it("uses the plan's grid and keeps the keyword count small", () => {
    const result = deriveSetup({ google, category: "Pharmacy", city: "Bilaspur", limits: { ...limits, gridSize: 5, keywordsPerSubject: 2 } });
    expect(result.ok && [result.value.gridSize, result.value.keywords.length]).toEqual([5, 2]);
    expect(AUTO_KEYWORD_COUNT).toBe(3);
  });

  it.each<[string, Partial<GoogleFacts>, string]>([
    ["no place id", { placeId: null }, "no_place_id"],
    ["a blank place id", { placeId: "  " }, "no_place_id"],
    ["no map location", { latlng: null }, "no_coordinates"],
    ["no language", { languageCode: null }, "no_language"],
    ["a language not offered", { languageCode: "zh-CN" }, "language_not_supported"],
    ["no country", { regionCode: null }, "no_country"],
    ["a country that is not a region code", { regionCode: "India" }, "no_country"],
  ])("refuses, saying what is missing, for %s", (_name, change, reason) => {
    const result = deriveSetup({ google: { ...google, ...change }, category: "Pharmacy", city: "Bilaspur", limits });
    expect(result).toMatchObject({ ok: false, reason });
    if (!result.ok) expect(result.message.length).toBeGreaterThan(10);
  });

  it("refuses when there is no category to build keywords from", () => {
    expect(deriveSetup({ google, category: null, city: "Bilaspur", limits })).toMatchObject({ ok: false, reason: "no_category" });
  });

  it("never guesses a country, a language or a location", () => {
    const result = deriveSetup({ google: { placeId: null, latlng: null, languageCode: null, regionCode: null }, category: "Pharmacy", city: "Pune", limits });
    expect(result.ok).toBe(false);
  });
});
