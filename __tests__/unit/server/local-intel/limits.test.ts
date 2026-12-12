import {
  DEFAULT_LIMIT_BOUNDS,
  HEAVY_LIMITS,
  LIMIT_CEILINGS,
  LIMIT_FLOORS,
  LITE_LIMITS,
  STANDARD_DEFAULT_LIMITS,
  NUMERIC_LIMIT_KEYS,
  type LimitBounds,
  type Limits,
} from "@/server/local-intel/config/limits";
import { LocalIntelCoreError } from "@/server/local-intel/core/errors";
import { checkRequest, resolveLimits } from "@/server/local-intel/core/limits";
import type { AiAssistantId } from "@/server/local-intel/ports/domain";

describe("the configured limits", () => {
  it.each([
    ["a leading competitor default", STANDARD_DEFAULT_LIMITS],
    ["Lite", LITE_LIMITS],
    ["Heavy", HEAVY_LIMITS],
  ])("keep the %s preset inside the ceilings and floors", (_name, limits) => {
    for (const key of NUMERIC_LIMIT_KEYS) {
      expect(limits[key]).toBeLessThanOrEqual(LIMIT_CEILINGS[key]);
      expect(limits[key]).toBeGreaterThanOrEqual(LIMIT_FLOORS[key]);
    }
    expect(limits.gridSize % 2).toBe(1);
    expect(limits.aiAssistants.every((a) => LIMIT_CEILINGS.aiAssistants.includes(a))).toBe(true);
  });

  it("matches a leading competitor's published numbers as defaults", () => {
    expect(STANDARD_DEFAULT_LIMITS).toMatchObject({ keywordsPerSubject: 10, gridSize: 13, competitorsShown: 3, competitorsTracked: 10 });
  });
});

describe("resolveLimits", () => {
  it("returns the defaults untouched when nothing overrides them", () => {
    const { limits, adjustments } = resolveLimits(STANDARD_DEFAULT_LIMITS);
    expect(limits).toEqual(STANDARD_DEFAULT_LIMITS);
    expect(adjustments).toEqual([]);
  });

  it("lets a plan override the app and a subject override the plan", () => {
    const { limits } = resolveLimits(STANDARD_DEFAULT_LIMITS, { keywordsPerSubject: 5, gridSize: 9 }, { keywordsPerSubject: 3 });
    expect(limits.keywordsPerSubject).toBe(3);
    expect(limits.gridSize).toBe(9);
    expect(limits.competitorsShown).toBe(STANDARD_DEFAULT_LIMITS.competitorsShown);
  });

  it("does not change its inputs", () => {
    const plan = { keywordsPerSubject: 5 };
    resolveLimits(STANDARD_DEFAULT_LIMITS, plan, {});
    expect(plan).toEqual({ keywordsPerSubject: 5 });
    expect(STANDARD_DEFAULT_LIMITS.keywordsPerSubject).toBe(10);
  });

  it("clamps a value above its ceiling and says which layer asked", () => {
    const { limits, adjustments } = resolveLimits(STANDARD_DEFAULT_LIMITS, { scansPerMonth: 30 });
    expect(limits.scansPerMonth).toBe(LIMIT_CEILINGS.scansPerMonth);
    expect(adjustments).toEqual([{ key: "scansPerMonth", layer: "plan", requested: 30, applied: LIMIT_CEILINGS.scansPerMonth, bound: "ceiling" }]);
  });

  it("raises a value below its floor", () => {
    const { limits, adjustments } = resolveLimits(STANDARD_DEFAULT_LIMITS, {}, { keywordsPerSubject: 0 });
    expect(limits.keywordsPerSubject).toBe(LIMIT_FLOORS.keywordsPerSubject);
    expect(adjustments[0]).toMatchObject({ key: "keywordsPerSubject", layer: "subject", bound: "floor" });
  });

  it("allows zero where the floor allows it, which turns a feature off", () => {
    expect(resolveLimits(STANDARD_DEFAULT_LIMITS, { scansPerMonth: 0 }).limits.scansPerMonth).toBe(0);
  });

  it.each([7.5, Number.NaN, Number.POSITIVE_INFINITY])("throws on a configured value that is not whole (%s)", (bad) => {
    expect(() => resolveLimits(STANDARD_DEFAULT_LIMITS, { keywordsPerSubject: bad })).toThrow(LocalIntelCoreError);
  });

  it("throws on an even grid size, which is a configuration bug", () => {
    expect(() => resolveLimits(STANDARD_DEFAULT_LIMITS, { gridSize: 8 })).toThrow(LocalIntelCoreError);
  });

  it("drops assistants the ceiling does not offer, and reports it", () => {
    const { limits, adjustments } = resolveLimits(STANDARD_DEFAULT_LIMITS, { aiAssistants: ["chatgpt", "bing" as unknown as AiAssistantId, "chatgpt"] });
    expect(limits.aiAssistants).toEqual(["chatgpt"]);
    expect(adjustments[0]).toMatchObject({ key: "aiAssistants", layer: "plan", bound: "not_offered" });
  });

  it("holds every layer to bounds a caller passes in", () => {
    const tight: LimitBounds = { ceilings: { ...LIMIT_CEILINGS, keywordsPerSubject: 4, aiAssistants: ["chatgpt"] }, floors: LIMIT_FLOORS };
    const { limits, adjustments } = resolveLimits(STANDARD_DEFAULT_LIMITS, {}, {}, tight);
    expect(limits.keywordsPerSubject).toBe(4);
    expect(limits.aiAssistants).toEqual(["chatgpt"]);
    expect(adjustments.map((a) => a.key).sort()).toEqual(["aiAssistants", "keywordsPerSubject"]);
  });

  it("uses the default bounds when none are passed", () => {
    expect(resolveLimits(STANDARD_DEFAULT_LIMITS, { competitorsShown: 99 }, {}, DEFAULT_LIMIT_BOUNDS).limits.competitorsShown).toBe(10);
  });
});

describe("checkRequest", () => {
  const limits: Limits = resolveLimits(STANDARD_DEFAULT_LIMITS, { keywordsPerSubject: 5, gridSize: 9 }).limits;

  it("accepts a request inside the limits, including a smaller grid", () => {
    expect(checkRequest(limits, { keywordsPerSubject: 5, gridSize: 7, aiAssistants: ["chatgpt"] })).toEqual({ ok: true });
    expect(checkRequest(limits, {})).toEqual({ ok: true });
  });

  it("refuses a request above a limit with a plain reason, and never changes it", () => {
    const result = checkRequest(limits, { keywordsPerSubject: 8, gridSize: 13 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reasons).toHaveLength(2);
      expect(result.reasons[0]).toContain("keywordsPerSubject is 8, above the 5");
    }
  });

  it("refuses an even grid size, a negative number and a fraction", () => {
    expect(checkRequest(limits, { gridSize: 6 }).ok).toBe(false);
    expect(checkRequest(limits, { keywordsPerSubject: -1 }).ok).toBe(false);
    expect(checkRequest(limits, { keywordsPerSubject: 2.5 }).ok).toBe(false);
  });

  it("refuses a value below its floor, so a request the grid maker would reject never gets through", () => {
    for (const request of [{ gridSize: 1 }, { gridSize: 0 }, { keywordsPerSubject: 0 }, { competitorsShown: 0 }]) {
      const result = checkRequest(limits, request);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reasons[0]).toContain("below the minimum");
    }
    expect(checkRequest(limits, { scansPerMonth: 0 })).toEqual({ ok: true });
  });

  it("holds requests to floors a caller passes in", () => {
    const strict: LimitBounds = { ceilings: LIMIT_CEILINGS, floors: { ...LIMIT_FLOORS, keywordsPerSubject: 3 } };
    expect(checkRequest(limits, { keywordsPerSubject: 2 }, strict).ok).toBe(false);
    expect(checkRequest(limits, { keywordsPerSubject: 3 }, strict).ok).toBe(true);
  });

  it("refuses assistants the plan does not include", () => {
    const result = checkRequest(limits, { aiAssistants: ["chatgpt", "grok"] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons[0]).toContain("grok");
  });
});
