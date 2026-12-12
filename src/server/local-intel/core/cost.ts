import { AI_PRICE_KEY, type PriceKey, type PriceTable } from "../config/prices";
import { PROFILE_REFRESH, SEARCH_VOLUME } from "../config/scan-settings";
import type { Limits } from "../config/limits";
import type { AiAssistantId } from "../ports/domain";
import { LocalIntelCoreError } from "./errors";
import { assertMicroUsd } from "./money";

/** How a request is bought: the cheap queue (minutes) or the live endpoint (immediate, dearer). */
export type BuyMode = "standard" | "live";

/** A price and what it was assumed from, when a caller allowed assumptions. */
export type CostEstimate = {
  readonly microUsd: number;
  /** Assistants billed at an assumed price. Empty for any estimate that can be bought. */
  readonly assumedAssistants: readonly AiAssistantId[];
};

/** Options shared by the AI and monthly estimates. */
export type EstimateOptions = {
  /** When set, an unpriced assistant is billed at this many micro-USD and listed in `assumedAssistants`. */
  readonly unpricedAssumptionMicroUsd?: number;
};

const NO_ASSUMPTIONS: readonly AiAssistantId[] = [];

function assertCount(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new LocalIntelCoreError("INVALID_INPUT", `${label} must be a non-negative whole number`);
  }
}

/** The price of one operation. Refuses an unpriced one instead of guessing. */
function priceOf(prices: PriceTable, key: PriceKey): number {
  const entry = prices[key];
  if (entry.microUsd === null) {
    throw new LocalIntelCoreError("UNPRICED", `No price is known for ${key}, so no estimate can be made`);
  }
  assertMicroUsd(entry.microUsd, key);
  return entry.microUsd;
}

/** Number of search tasks a grid scan buys: one per point per keyword. */
export function gridTaskCount(gridSize: number, keywords: number): number {
  assertCount(gridSize, "gridSize");
  assertCount(keywords, "keywords");
  return gridSize * gridSize * keywords;
}

/** Cost of one heat-map scan: `gridSize x gridSize` points for each keyword. */
export function estimateGridScan(
  params: { readonly gridSize: number; readonly keywords: number; readonly mode?: BuyMode },
  prices: PriceTable,
): CostEstimate {
  const unit = priceOf(prices, params.mode === "live" ? "mapsSearchLive" : "mapsSearchStandard");
  return { microUsd: gridTaskCount(params.gridSize, params.keywords) * unit, assumedAssistants: NO_ASSUMPTIONS };
}

/** Cost of refreshing the profiles of `competitors` businesses once: business info plus their recent posts. */
export function estimateProfileRefresh(params: { readonly competitors: number }, prices: PriceTable): CostEstimate {
  assertCount(params.competitors, "competitors");
  const blocks = Math.ceil(PROFILE_REFRESH.updatesRequested / PROFILE_REFRESH.updatesBlockSize);
  const perCompetitor =
    priceOf(prices, "businessInfo") + priceOf(prices, "businessUpdatesBase") + blocks * priceOf(prices, "businessUpdatesPerBlock");
  return { microUsd: params.competitors * perCompetitor, assumedAssistants: NO_ASSUMPTIONS };
}

/**
 * Cost of one AI check: every question asked of every assistant. An unpriced assistant makes this throw, unless the
 * caller passes an assumption, in which case the result names the assistants it assumed (for "what would six cost").
 */
export function estimateAiCheck(
  params: { readonly questions: number; readonly assistants: readonly AiAssistantId[] },
  prices: PriceTable,
  options: EstimateOptions = {},
): CostEstimate {
  assertCount(params.questions, "questions");
  let perQuestion = 0;
  const assumed: AiAssistantId[] = [];
  for (const assistant of params.assistants) {
    const entry = prices[AI_PRICE_KEY[assistant]];
    if (entry.microUsd !== null) {
      perQuestion += entry.microUsd;
    } else if (options.unpricedAssumptionMicroUsd !== undefined) {
      assertMicroUsd(options.unpricedAssumptionMicroUsd, "unpricedAssumptionMicroUsd");
      perQuestion += options.unpricedAssumptionMicroUsd;
      assumed.push(assistant);
    } else {
      throw new LocalIntelCoreError("UNPRICED", `No price is known for ${assistant}, so no estimate can be made`);
    }
  }
  return { microUsd: params.questions * perQuestion, assumedAssistants: assumed };
}

/** Cost of one search-volume check for `keywords` keywords, in as many requests as the vendor's limit needs. */
export function estimateSearchVolume(
  params: { readonly keywords: number; readonly mode?: BuyMode },
  prices: PriceTable,
): CostEstimate {
  assertCount(params.keywords, "keywords");
  const requests = Math.ceil(params.keywords / SEARCH_VOLUME.maxKeywordsPerRequest);
  const unit = priceOf(prices, params.mode === "live" ? "searchVolumeLive" : "searchVolumeQueued");
  return { microUsd: requests * unit, assumedAssistants: NO_ASSUMPTIONS };
}

/** A month's data cost for one subject, by part. */
export type MonthlyEstimate = {
  readonly grid: number;
  readonly profiles: number;
  readonly ai: number;
  readonly searchVolume: number;
  readonly totalMicroUsd: number;
  readonly assumedAssistants: readonly AiAssistantId[];
};

/**
 * The data cost of one subject for one month at the given limits. Read from the resolved limits, so changing a limit
 * changes the estimate with no other edit (rule 39). Messaging is not included; it is priced by its own decision.
 */
export function estimateMonthly(
  limits: Limits,
  prices: PriceTable,
  options: EstimateOptions & { readonly gridMode?: BuyMode; readonly volumeMode?: BuyMode } = {},
): MonthlyEstimate {
  const grid =
    limits.scansPerMonth *
    estimateGridScan({ gridSize: limits.gridSize, keywords: limits.keywordsPerSubject, mode: options.gridMode }, prices).microUsd;
  const profiles =
    limits.profileRefreshesPerMonth * estimateProfileRefresh({ competitors: limits.competitorsTracked }, prices).microUsd;
  const aiCheck = estimateAiCheck({ questions: limits.aiQuestionsPerCheck, assistants: limits.aiAssistants }, prices, options);
  const ai = limits.aiChecksPerMonth * aiCheck.microUsd;
  const searchVolume =
    limits.searchVolumeChecksPerMonth *
    estimateSearchVolume({ keywords: limits.keywordsPerSubject, mode: options.volumeMode }, prices).microUsd;
  return {
    grid,
    profiles,
    ai,
    searchVolume,
    totalMicroUsd: grid + profiles + ai + searchVolume,
    assumedAssistants: aiCheck.assumedAssistants,
  };
}
