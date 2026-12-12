import type { AiAssistantId } from "../ports/domain";
import { GRID_BOUNDS } from "./scan-settings";

/**
 * The tracking numbers of the module (rule 38). A leading competitor's numbers are the starting defaults, never fixed values:
 * the host app, a plan or an admin changes them, and the estimator and the spend ledger read the result.
 */
export const NUMERIC_LIMIT_KEYS = [
  "keywordsPerSubject",
  "gridSize",
  "maxRadiusM",
  "scansPerMonth",
  "competitorsShown",
  "competitorsTracked",
  "profileRefreshesPerMonth",
  "aiQuestionsPerCheck",
  "aiChecksPerMonth",
  "searchVolumeChecksPerMonth",
  "freeAuditKeywords",
  "freeAuditsPerBusiness",
  "freeAuditBusinessesPerAccount",
  "reviewMessagesPerMonth",
] as const;

/** One of the numeric limits. */
export type NumericLimitKey = (typeof NUMERIC_LIMIT_KEYS)[number];

/** A full set of limits. `gridSize` is the largest grid allowed and is always odd. */
export type Limits = Readonly<Record<NumericLimitKey, number>> & {
  readonly aiAssistants: readonly AiAssistantId[];
};

/** A partial set of limits from one layer (a plan or a subject). */
export type LimitOverride = Partial<Limits>;

/** The hard ceilings and floors every layer is held to. */
export type LimitBounds = {
  readonly ceilings: Limits;
  readonly floors: Readonly<Record<NumericLimitKey, number>>;
};

/**
 * A leading competitor level, from their pages and our research: up to 10 keywords, a 13 x 13 grid, the top 3 competitors shown
 * and the top 10 tracked, a monthly heat map and AI check. Four assistants are on by default because those are the
 * ones with a documented price; Grok, Llama and Claude join after their price is known.
 */
export const STANDARD_DEFAULT_LIMITS: Limits = {
  keywordsPerSubject: 10,
  gridSize: 13,
  maxRadiusM: 50_000,
  scansPerMonth: 1,
  competitorsShown: 3,
  competitorsTracked: 10,
  profileRefreshesPerMonth: 4,
  aiQuestionsPerCheck: 10,
  aiChecksPerMonth: 1,
  searchVolumeChecksPerMonth: 1,
  freeAuditKeywords: 3,
  freeAuditsPerBusiness: 1,
  freeAuditBusinessesPerAccount: 3,
  reviewMessagesPerMonth: 100,
  aiAssistants: ["chatgpt", "gemini", "perplexity", "google_ai_overview"],
};

/**
 * Hard ceilings: nothing above these can be configured. The free-audit ceilings equal the defaults until the owner
 * decides otherwise (plan section 3.11); raising one needs a recorded decision.
 */
export const LIMIT_CEILINGS: Limits = {
  keywordsPerSubject: 10,
  gridSize: 13,
  maxRadiusM: 50_000,
  scansPerMonth: 4,
  competitorsShown: 10,
  competitorsTracked: 10,
  profileRefreshesPerMonth: 5,
  aiQuestionsPerCheck: 10,
  aiChecksPerMonth: 5,
  searchVolumeChecksPerMonth: 4,
  freeAuditKeywords: 3,
  freeAuditsPerBusiness: 1,
  freeAuditBusinessesPerAccount: 3,
  reviewMessagesPerMonth: 500,
  aiAssistants: ["chatgpt", "gemini", "perplexity", "google_ai_overview", "grok", "llama", "claude"],
};

/** Floors: the smallest value that still makes sense. Zero turns a feature off. */
export const LIMIT_FLOORS: LimitBounds["floors"] = {
  keywordsPerSubject: 1,
  gridSize: GRID_BOUNDS.minGridSize,
  maxRadiusM: GRID_BOUNDS.minRadiusM,
  scansPerMonth: 0,
  competitorsShown: 1,
  competitorsTracked: 1,
  profileRefreshesPerMonth: 0,
  aiQuestionsPerCheck: 1,
  aiChecksPerMonth: 0,
  searchVolumeChecksPerMonth: 0,
  freeAuditKeywords: 1,
  freeAuditsPerBusiness: 0,
  freeAuditBusinessesPerAccount: 0,
  reviewMessagesPerMonth: 0,
};

/** The bounds used unless a caller passes its own. */
export const DEFAULT_LIMIT_BOUNDS: LimitBounds = { ceilings: LIMIT_CEILINGS, floors: LIMIT_FLOORS };

/** A small, cheap setup: a 7 x 7 grid, 3 keywords, a light profile and AI check (about $0.26 a month). */
export const LITE_LIMITS: Limits = {
  ...STANDARD_DEFAULT_LIMITS,
  keywordsPerSubject: 3,
  gridSize: 7,
  competitorsTracked: 3,
  profileRefreshesPerMonth: 1,
  aiQuestionsPerCheck: 3,
};

/** The heaviest setup the ceilings allow, weekly everything. Used to show the worst case, not as a default. */
export const HEAVY_LIMITS: Limits = {
  ...STANDARD_DEFAULT_LIMITS,
  scansPerMonth: 4,
  aiChecksPerMonth: 4,
};
