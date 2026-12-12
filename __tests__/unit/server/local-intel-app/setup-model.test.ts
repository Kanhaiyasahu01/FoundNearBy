import { STANDARD_DEFAULT_LIMITS, RADIUS_PRESETS_M } from "@/server/local-intel";
import {
  areaForRadius,
  distanceUnitForCountry,
  ordinalDay,
  parseKeywords,
  parseLatLng,
  parseReportDay,
  parseSetupForm,
} from "@/server/local-intel-app/setup-model";

const limits = STANDARD_DEFAULT_LIMITS;

describe("parseReportDay", () => {
  it("accepts a whole day from 1 to 28", () => {
    for (const day of [1, 9, 15, 28]) expect(parseReportDay(String(day))).toEqual({ ok: true, day });
    expect(parseReportDay(" 12 ")).toEqual({ ok: true, day: 12 });
  });

  it.each(["", "0", "29", "31", "-1", "1.5", "abc", "12abc", "１２", "1e1", "009", "  "])("refuses %p with a plain reason", (raw) => {
    expect(parseReportDay(raw)).toEqual({ ok: false, error: "Choose a day of the month from 1 to 28." });
  });

  it("refuses anything that is not text, such as a missing field or an uploaded file", () => {
    for (const raw of [null, undefined, 12, {}, []]) expect(parseReportDay(raw).ok).toBe(false);
  });
});

describe("ordinalDay", () => {
  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [4, "4th"],
    [10, "10th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [21, "21st"],
    [22, "22nd"],
    [23, "23rd"],
    [28, "28th"],
  ])("writes day %i as %s", (day, text) => {
    expect(ordinalDay(day)).toBe(text);
  });
});

function form(overrides: Record<string, string> = {}): FormData {
  const data = new FormData();
  const base: Record<string, string> = {
    placeId: "ChIJ4-xf3CIFKDoR9E_304gtLrw",
    latlng: "21.9, 82.1",
    country: "in",
    language: "hi",
    keywords: "pharmacy near me\nmedical store",
    gridSize: "5",
    area: "city",
  };
  for (const [key, value] of Object.entries({ ...base, ...overrides })) data.set(key, value);
  return data;
}

describe("parseLatLng", () => {
  it.each([
    ["28.6139, 77.2090", { lat: 28.6139, lng: 77.209 }],
    ["40.7128 -74.0060", { lat: 40.7128, lng: -74.006 }],
    ["  -33.8688,151.2093 ", { lat: -33.8688, lng: 151.2093 }],
    ["0, 0", { lat: 0, lng: 0 }],
    ["https://www.google.com/maps/place/Sunrise+Medical/@21.9052,82.1357,17z/data=!3m1!4b1", { lat: 21.9052, lng: 82.1357 }],
    ["https://www.google.com/maps/place/X/data=!4m6!3m5!1s0x0:0x1!8m2!3d28.6139!4d77.209", { lat: 28.6139, lng: 77.209 }],
    ["https://www.google.com/maps/@-33.8688,151.2093,12z", { lat: -33.8688, lng: 151.2093 }],
  ])("reads %p", (text, expected) => {
    expect(parseLatLng(text)).toEqual(expected);
  });

  it.each([
    "https://maps.app.goo.gl/abc123",
    "https://www.google.com/maps/place/Nowhere",
    "https://www.google.com/maps/@95.0,10.0,12z",
    "https://www.google.com/maps/@10.0,190.0,12z",
  ])("rejects a link that carries no usable numbers: %p", (text) => {
    expect(parseLatLng(text)).toBeNull();
  });

  it.each(["", "abc", "28.6139", "28.6139, 77.2090, 5", "91, 10", "86, 10", "10, 181", "N 28.6, E 77.2", "1e3, 5"])("rejects %p", (text) => {
    expect(parseLatLng(text)).toBeNull();
  });
});

describe("parseKeywords", () => {
  it("splits on lines and commas, trims, collapses spaces and drops repeats ignoring case", () => {
    expect(parseKeywords("Pharmacy  near me\n pharmacy near me ,Chemist,, \nCHEMIST")).toEqual(["Pharmacy near me", "Chemist"]);
  });

  it("returns an empty list for nothing", () => {
    expect(parseKeywords("  \n ,")).toEqual([]);
  });
});

describe("parseSetupForm", () => {
  it("accepts a complete form and normalises country and radius", () => {
    const parsed = parseSetupForm(form(), limits);
    expect(parsed).toEqual({
      ok: true,
      value: {
        placeId: "ChIJ4-xf3CIFKDoR9E_304gtLrw",
        lat: 21.9,
        lng: 82.1,
        countryIso: "IN",
        languageCode: "hi",
        keywords: ["pharmacy near me", "medical store"],
        gridSize: 5,
        radiusM: RADIUS_PRESETS_M.city,
      },
    });
  });

  it.each([
    ["no place id", { placeId: "" }],
    ["a short place id", { placeId: "abc" }],
    ["a bad location", { latlng: "here" }],
    ["a missing country", { country: "" }],
    ["a three-letter country", { country: "IND" }],
    ["no language chosen", { language: "" }],
    ["a language not offered", { language: "xx" }],
    ["no keywords", { keywords: " " }],
    ["too many keywords", { keywords: Array.from({ length: 11 }, (_, i) => `word ${i}`).join("\n") }],
    ["a keyword that is too long", { keywords: "x".repeat(81) }],
    ["an even grid", { gridSize: "6" }],
    ["a grid below 3", { gridSize: "1" }],
    ["a grid above the limit", { gridSize: "15" }],
    ["a grid that is not a number", { gridSize: "big" }],
    ["an unknown area", { area: "moon" }],
  ])("refuses %s with one sentence", (_name, change) => {
    const parsed = parseSetupForm(form(change), limits);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.length).toBeGreaterThan(10);
  });

  it("holds the radius to the plan's maximum", () => {
    const small = { ...limits, maxRadiusM: 3_000 };
    const parsed = parseSetupForm(form({ area: "rural" }), small);
    expect(parsed.ok && parsed.value.radiusM).toBe(3_000);
  });

  it("never fills in a language or country for the owner", () => {
    expect(parseSetupForm(form({ language: "", country: "" }), limits).ok).toBe(false);
  });

  it("does not accept a place id that could break out of a path or query", () => {
    expect(parseSetupForm(form({ placeId: "ChIJ../../etc/passwd" }), limits).ok).toBe(false);
    expect(parseSetupForm(form({ placeId: "ChIJabc?x=1&y=2zz" }), limits).ok).toBe(false);
  });
});

describe("display helpers", () => {
  it("shows miles for the US and UK, kilometres elsewhere", () => {
    expect(distanceUnitForCountry("US")).toBe("mi");
    expect(distanceUnitForCountry("gb")).toBe("mi");
    expect(distanceUnitForCountry("IN")).toBe("km");
    expect(distanceUnitForCountry("DE")).toBe("km");
  });

  it("finds the area kind closest to a stored radius", () => {
    expect(areaForRadius(1_000)).toBe("dense_city");
    expect(areaForRadius(5_000)).toBe("city");
    expect(areaForRadius(14_000)).toBe("rural");
    expect(areaForRadius(2_000)).toBe("dense_city");
  });
});
