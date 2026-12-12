import {
  DEFAULT_LIMIT_BOUNDS,
  NUMERIC_LIMIT_KEYS,
  type LimitBounds,
  type LimitOverride,
  type Limits,
  type NumericLimitKey,
} from "../config/limits";
import type { AiAssistantId } from "../ports/domain";
import { LocalIntelCoreError } from "./errors";

/** Which layer a value came from. */
export type LimitLayer = "app" | "plan" | "subject";

/** A value that was held to a bound while resolving, so a plan or admin can see it was not honoured as asked. */
export type LimitAdjustment = {
  readonly key: keyof Limits;
  readonly layer: LimitLayer;
  readonly requested: number | readonly AiAssistantId[];
  readonly applied: number | readonly AiAssistantId[];
  readonly bound: "ceiling" | "floor" | "not_offered";
};

/** The merged limits and anything that had to be held to a bound on the way. */
export type ResolvedLimits = { readonly limits: Limits; readonly adjustments: readonly LimitAdjustment[] };

function assertValidNumber(key: NumericLimitKey, layer: LimitLayer, value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new LocalIntelCoreError("INVALID_INPUT", `The ${layer} value for ${key} must be a whole number`);
  }
  if (key === "gridSize" && value % 2 === 0) {
    throw new LocalIntelCoreError("INVALID_INPUT", `The ${layer} value for gridSize must be odd so the grid has a centre`);
  }
}

/**
 * Merges the layers (the app's defaults, then a plan, then a subject) and holds every value to its bounds (rule 38).
 * A later layer wins. A value above a ceiling or below a floor is clamped and listed in `adjustments`; a value that is
 * not a whole number (or an even grid size) is a configuration bug and throws. Assistants the ceiling does not offer
 * are dropped and listed. Use {@link checkRequest} to refuse an end-user request outright.
 */
export function resolveLimits(
  appDefaults: Limits,
  planOverride: LimitOverride = {},
  subjectOverride: LimitOverride = {},
  bounds: LimitBounds = DEFAULT_LIMIT_BOUNDS,
): ResolvedLimits {
  const adjustments: LimitAdjustment[] = [];
  const layers: readonly [LimitLayer, LimitOverride][] = [
    ["app", appDefaults],
    ["plan", planOverride],
    ["subject", subjectOverride],
  ];

  const numbers = {} as Record<NumericLimitKey, number>;
  for (const key of NUMERIC_LIMIT_KEYS) {
    let value = appDefaults[key];
    let from: LimitLayer = "app";
    for (const [layer, override] of layers) {
      const candidate = override[key];
      if (candidate !== undefined) {
        value = candidate;
        from = layer;
      }
    }
    assertValidNumber(key, from, value);
    const ceiling = bounds.ceilings[key];
    const floor = bounds.floors[key];
    if (value > ceiling) {
      adjustments.push({ key, layer: from, requested: value, applied: ceiling, bound: "ceiling" });
      value = ceiling;
    } else if (value < floor) {
      adjustments.push({ key, layer: from, requested: value, applied: floor, bound: "floor" });
      value = floor;
    }
    numbers[key] = value;
  }

  let assistants: readonly AiAssistantId[] = appDefaults.aiAssistants;
  let assistantsFrom: LimitLayer = "app";
  for (const [layer, override] of layers) {
    if (override.aiAssistants !== undefined) {
      assistants = override.aiAssistants;
      assistantsFrom = layer;
    }
  }
  const offered = bounds.ceilings.aiAssistants;
  const kept = [...new Set(assistants)].filter((a) => offered.includes(a));
  if (kept.length !== new Set(assistants).size) {
    adjustments.push({ key: "aiAssistants", layer: assistantsFrom, requested: assistants, applied: kept, bound: "not_offered" });
  }

  return { limits: { ...numbers, aiAssistants: kept }, adjustments };
}

/** The result of checking a request against resolved limits. */
export type RequestCheck = { readonly ok: true } | { readonly ok: false; readonly reasons: readonly string[] };

/**
 * Checks what a user asked for (for example 12 keywords, a 15 x 15 grid) against the limits that apply to them. It never
 * changes the request: it refuses with plain reasons, so the user is told instead of silently getting less. Limits are
 * not for end users to raise, because they drive cost (rule 39).
 */
export function checkRequest(
  limits: Limits,
  requested: LimitOverride,
  bounds: LimitBounds = DEFAULT_LIMIT_BOUNDS,
): RequestCheck {
  const reasons: string[] = [];
  for (const key of NUMERIC_LIMIT_KEYS) {
    const value = requested[key];
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value)) {
      reasons.push(`${key} must be a whole number`);
    } else if (value < bounds.floors[key]) {
      reasons.push(`${key} is ${value}, below the minimum of ${bounds.floors[key]}`);
    } else if (value > limits[key]) {
      reasons.push(`${key} is ${value}, above the ${limits[key]} your plan allows`);
    } else if (key === "gridSize" && value % 2 === 0) {
      reasons.push("gridSize must be odd so the grid has a centre");
    }
  }
  if (requested.aiAssistants !== undefined) {
    const notAllowed = requested.aiAssistants.filter((a) => !limits.aiAssistants.includes(a));
    if (notAllowed.length > 0) reasons.push(`aiAssistants not included in your plan: ${notAllowed.join(", ")}`);
  }
  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}
