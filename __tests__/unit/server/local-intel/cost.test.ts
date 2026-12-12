import {
  HEAVY_LIMITS,
  LITE_LIMITS,
  STANDARD_DEFAULT_LIMITS,
  type Limits,
} from "@/server/local-intel/config/limits";
import { AI_PRICE_KEY, UNPRICED_ASSUMPTION_MICRO_USD, type PriceTable } from "@/server/local-intel/config/prices";
import {
  estimateAiCheck,
  estimateGridScan,
  estimateMonthly,
  estimateProfileRefresh,
  estimateSearchVolume,
  gridTaskCount,
} from "@/server/local-intel/core/cost";
import { LocalIntelCoreError } from "@/server/local-intel/core/errors";
import { AI_ASSISTANT_IDS } from "@/server/local-intel/ports/domain";
import { DATAFORSEO_PRICES } from "@/server/local-intel/providers/dataforseo/prices";

const prices = DATAFORSEO_PRICES;
const ALL_SEVEN: Limits = { ...STANDARD_DEFAULT_LIMITS, aiAssistants: [...AI_ASSISTANT_IDS] };

describe("estimateGridScan", () => {
  it("buys one search per point per keyword", () => {
    expect(gridTaskCount(13, 10)).toBe(1_690);
    expect(estimateGridScan({ gridSize: 13, keywords: 10 }, prices).microUsd).toBe(1_014_000); // $1.014
    expect(estimateGridScan({ gridSize: 3, keywords: 1 }, prices).microUsd).toBe(5_400); // the R1 probe: $0.0054
  });

  it("prices live searches higher than queued ones", () => {
    expect(estimateGridScan({ gridSize: 3, keywords: 1, mode: "live" }, prices).microUsd).toBe(18_000);
  });

  it("is zero for zero keywords", () => {
    expect(estimateGridScan({ gridSize: 13, keywords: 0 }, prices).microUsd).toBe(0);
  });

  it.each([-1, 1.5, Number.NaN])("refuses a bad count %s", (bad) => {
    expect(() => estimateGridScan({ gridSize: 13, keywords: bad }, prices)).toThrow(LocalIntelCoreError);
    expect(() => estimateGridScan({ gridSize: bad, keywords: 1 }, prices)).toThrow(LocalIntelCoreError);
  });
});

describe("estimateProfileRefresh", () => {
  it("costs info plus recent posts per competitor (the $0.00375 of the plan)", () => {
    expect(estimateProfileRefresh({ competitors: 1 }, prices).microUsd).toBe(3_750);
    expect(estimateProfileRefresh({ competitors: 10 }, prices).microUsd).toBe(37_500);
    expect(estimateProfileRefresh({ competitors: 0 }, prices).microUsd).toBe(0);
  });
});

describe("estimateAiCheck", () => {
  const four = ["chatgpt", "gemini", "perplexity", "google_ai_overview"] as const;

  it("sums every question over every priced assistant", () => {
    const e = estimateAiCheck({ questions: 10, assistants: four }, prices);
    expect(e.microUsd).toBe(226_000);
    expect(e.assumedAssistants).toEqual([]);
  });

  it("refuses an unpriced assistant instead of guessing", () => {
    expect(() => estimateAiCheck({ questions: 1, assistants: ["grok"] }, prices)).toThrow(LocalIntelCoreError);
    expect(() => estimateAiCheck({ questions: 1, assistants: ["claude"] }, prices)).toThrow(
      expect.objectContaining({ code: "UNPRICED" }),
    );
  });

  it("can answer a what-if with an assumption, and names the assistants it assumed", () => {
    const e = estimateAiCheck({ questions: 10, assistants: AI_ASSISTANT_IDS }, prices, {
      unpricedAssumptionMicroUsd: UNPRICED_ASSUMPTION_MICRO_USD,
    });
    expect(e.microUsd).toBe(544_000);
    expect(e.assumedAssistants).toEqual(["grok", "llama", "claude"]);
  });

  it("is zero with no assistants or no questions", () => {
    expect(estimateAiCheck({ questions: 10, assistants: [] }, prices).microUsd).toBe(0);
    expect(estimateAiCheck({ questions: 0, assistants: four }, prices).microUsd).toBe(0);
  });
});

describe("estimateSearchVolume", () => {
  it("is one request up to the vendor's keyword limit, then one more per block", () => {
    expect(estimateSearchVolume({ keywords: 10, mode: "live" }, prices).microUsd).toBe(90_000);
    expect(estimateSearchVolume({ keywords: 1_000, mode: "live" }, prices).microUsd).toBe(90_000);
    expect(estimateSearchVolume({ keywords: 1_001, mode: "live" }, prices).microUsd).toBe(180_000);
    expect(estimateSearchVolume({ keywords: 10 }, prices).microUsd).toBe(60_000);
    expect(estimateSearchVolume({ keywords: 0 }, prices).microUsd).toBe(0);
  });
});

describe("estimateMonthly", () => {
  it("prices the a leading competitor default setup from its limits (four priced assistants)", () => {
    const e = estimateMonthly(STANDARD_DEFAULT_LIMITS, prices, { volumeMode: "live" });
    expect(e).toMatchObject({ grid: 1_014_000, profiles: 150_000, ai: 226_000, searchVolume: 90_000, totalMicroUsd: 1_480_000 });
    expect(e.assumedAssistants).toEqual([]);
  });

  it("reproduces the plan's about-$1.81 a leading competitor figure when Grok, Llama and Claude are assumed", () => {
    const e = estimateMonthly(ALL_SEVEN, prices, { volumeMode: "live", unpricedAssumptionMicroUsd: UNPRICED_ASSUMPTION_MICRO_USD });
    expect(e.assumedAssistants).toEqual(["grok", "llama", "claude"]);
    expect(e.totalMicroUsd).toBeGreaterThan(1_750_000);
    expect(e.totalMicroUsd).toBeLessThan(1_850_000);
  });

  it("refuses the seven-assistant setup without an assumption", () => {
    expect(() => estimateMonthly(ALL_SEVEN, prices)).toThrow(LocalIntelCoreError);
  });

  it("prices the Lite setup at about a quarter of a dollar", () => {
    expect(estimateMonthly(LITE_LIMITS, prices, { volumeMode: "live" })).toMatchObject({
      grid: 88_200,
      profiles: 11_250,
      ai: 67_800,
      searchVolume: 90_000,
      totalMicroUsd: 257_250,
    });
  });

  it("prices the heaviest setup with weekly scans and checks", () => {
    expect(estimateMonthly(HEAVY_LIMITS, prices, { volumeMode: "live" }).totalMicroUsd).toBe(5_200_000);
  });

  it("follows the limits: changing a number changes the estimate with no other edit", () => {
    const base = estimateMonthly(STANDARD_DEFAULT_LIMITS, prices).grid;
    expect(estimateMonthly({ ...STANDARD_DEFAULT_LIMITS, scansPerMonth: 2 }, prices).grid).toBe(base * 2);
    expect(estimateMonthly({ ...STANDARD_DEFAULT_LIMITS, scansPerMonth: 0 }, prices).grid).toBe(0);
    expect(estimateMonthly({ ...STANDARD_DEFAULT_LIMITS, gridSize: 7 }, prices).grid).toBe(49 * 10 * 600);
  });

  it("uses whatever price table it is given (a second vendor's prices)", () => {
    const doubled = Object.fromEntries(
      Object.entries(prices).map(([key, entry]) => [key, entry.microUsd === null ? entry : { ...entry, microUsd: entry.microUsd * 2 }]),
    ) as PriceTable;
    expect(estimateMonthly(STANDARD_DEFAULT_LIMITS, doubled).totalMicroUsd).toBe(estimateMonthly(STANDARD_DEFAULT_LIMITS, prices).totalMicroUsd * 2);
  });

  it("only ever produces whole micro-dollars", () => {
    const e = estimateMonthly(HEAVY_LIMITS, prices, { volumeMode: "live" });
    for (const value of [e.grid, e.profiles, e.ai, e.searchVolume, e.totalMicroUsd]) expect(Number.isInteger(value)).toBe(true);
  });
});

describe("the price table", () => {
  const entries = Object.entries(prices);

  it("has an entry for every assistant", () => {
    for (const id of AI_ASSISTANT_IDS) expect(prices[AI_PRICE_KEY[id]]).toBeDefined();
  });

  it("holds whole micro-dollars, never floats", () => {
    for (const [, entry] of entries) {
      if (entry.microUsd !== null) expect(Number.isSafeInteger(entry.microUsd) && entry.microUsd > 0).toBe(true);
    }
  });

  it("gives every price a source address and the date it was read (rule 24)", () => {
    for (const [, entry] of entries) {
      expect(entry.sourceUrl).toMatch(/^https:\/\//);
      expect(entry.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("marks exactly Grok, Llama and Claude as unpriced, and nothing as verified before a real call", () => {
    const unpriced = entries.filter(([, e]) => e.status === "unpriced").map(([key]) => key).sort();
    expect(unpriced).toEqual(["aiClaude", "aiGrok", "aiLlama"]);
    expect(entries.some(([, e]) => e.status === "verified")).toBe(false);
  });
});
