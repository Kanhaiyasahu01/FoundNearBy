/**
 * Recorded scan facts. These are not tracking limits (those live in `limits.ts` and can be changed per plan).
 * Each one is here because a test or a vendor document showed it, and each carries the reason. Change one only
 * with a recorded reason (rule 22).
 */

/**
 * How a Maps rank search is asked. Zoom 13 covers about 8 km; at zoom 15 a 9 x 9 grid over 5 km found the
 * business at only 3 of 81 points (OpenGMB run, 2026-10-24). `searchThisArea` is off because the vendor's default
 * restricts results to the zoom viewport, unlike a person typing into Maps. Depth 20 is one billing unit.
 */
export const MAPS_SCAN = {
  zoom: 13,
  searchThisArea: false,
  depth: 20,
  device: "mobile",
  /** Average-rank stand-in for "not found": one worse than the deepest result fetched (rule 19). */
  notFoundRank: 21,
} as const;

/**
 * Click-share points for a position on the map, the table a leading competitor publishes for its improvement percentage (help article "How
 * A leading competitor's heatmap report improvement percentages are calculated", read 2026-12-01): rank 1 is 30, 2 is 20, 3 is 15, 4 is 10, 5 is 8,
 * 6 is 6, 7 is 4, 8 is 3, 9 is 2, 10 is 2, 11 is 1, then 0.9 down to 0.1 at rank 20. Index 0 is rank 1. A business that is not found
 * scores 0. The table is a leading competitor's own claim about how searchers click; it is a convention for comparing scans, not a measurement.
 */
export const CLICK_SHARE_BY_RANK: readonly number[] = [30, 20, 15, 10, 8, 6, 4, 3, 2, 2, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1];

/** Where a rank turns from good to weak. Presentation bands, shared by the heat map and the report. */
export const RANK_BANDS = {
  /** Ranks up to this are "top" (a leading competitor's top 3 and the map pack). */
  top: 3,
  /** Ranks up to this are "good"; beyond it (up to the scan depth) they are "deep". */
  good: 10,
} as const;

/** Geometric floors. The ceilings (largest grid, largest radius) are limits and live in `limits.ts`. */
export const GRID_BOUNDS = {
  minGridSize: 3,
  minRadiusM: 100,
} as const;

/**
 * Radius by area type, in metres. A leading competitor's advice is in miles (dense city 0.6, city 3, rural 9), converted here.
 * The screen formats metres as kilometres or miles by the user's setting.
 */
export const RADIUS_PRESETS_M = {
  dense_city: 1_000,
  city: 5_000,
  rural: 15_000,
} as const;

/** The kinds of area listed in {@link RADIUS_PRESETS_M}. */
export type AreaType = keyof typeof RADIUS_PRESETS_M;

/** What a competitor profile refresh asks for. */
export const PROFILE_REFRESH = {
  /** Recent posts requested with each refresh; billed in blocks of ten. */
  updatesRequested: 10,
  updatesBlockSize: 10,
} as const;

/** The kind of run that scans a heat-map grid. Other kinds (profiles, AI checks, volume) get their own. */
export const RUN_KIND_GRID = "grid";

/**
 * How many of a keyword's newest finished scans keep competitor names and addresses (when storing them is switched on). Older
 * scans keep every rank and pin, so history and before-and-after still work, but their competitor names and addresses are
 * cleared. A limit on how long vendor data holding names stays with us; our choice, not a vendor fact (ADR 0044).
 */
export const NAMES_KEPT_FOR_SCANS = 2;

/** How a scan is stepped through the job queue. These are our choices, not vendor facts. */
export const SCAN_JOB = {
  /** First look for results soon after submitting (the sandbox answers at once). */
  firstPollMs: 5_000,
  /** Then look steadily; the vendor's standard queue usually answers in minutes. */
  laterPollMs: 30_000,
  /** A run not finished after this long is closed with what it has, so nothing stays "running" forever (rule 28). */
  giveUpMs: 3 * 60 * 60 * 1000,
  /** A point claimed for submitting and never recorded this long ago is treated as unknown, and never resubmitted. */
  stuckSubmittingMs: 10 * 60 * 1000,
  /** Results fetched at the same time in one polling round. */
  collectConcurrency: 8,
  /** An identical finished live scan inside this window is shown again instead of being bought again (rule 31). */
  reuseWindowMs: 6 * 60 * 60 * 1000,
} as const;

/** How many keywords one search-volume request can carry (vendor limit). */
export const SEARCH_VOLUME = {
  maxKeywordsPerRequest: 1_000,
} as const;

/**
 * Momentum compares a profile with an earlier snapshot of itself. The baseline is the snapshot whose age is closest
 * to the window; if none is within the tolerance, momentum says so instead of labelling another span "30 days".
 */
export const MOMENTUM = {
  windowDays: 30,
  toleranceDays: 10,
} as const;
