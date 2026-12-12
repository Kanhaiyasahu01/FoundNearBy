/**
 * The public interface of the local-intel module. This is the only barrel; everything else is imported by path inside
 * the module. Host apps import from here only. Slice 1 exposes the pure core; later slices add `createLocalIntel`.
 */
export { METHODOLOGY_VERSION } from "./config/methodology";
export {
  DEFAULT_LIMIT_BOUNDS,
  HEAVY_LIMITS,
  LIMIT_CEILINGS,
  LIMIT_FLOORS,
  LITE_LIMITS,
  STANDARD_DEFAULT_LIMITS,
  NUMERIC_LIMIT_KEYS,
  type LimitBounds,
  type LimitOverride,
  type Limits,
  type NumericLimitKey,
} from "./config/limits";
export { AI_PRICE_KEY, UNPRICED_ASSUMPTION_MICRO_USD, type PriceEntry, type PriceKey, type PriceTable } from "./config/prices";
export { GRID_BOUNDS, MAPS_SCAN, RADIUS_PRESETS_M, RANK_BANDS, type AreaType } from "./config/scan-settings";
export { LocalIntelCoreError, type CoreErrorCode } from "./core/errors";
export {
  buildGrid,
  formatDistance,
  gridStepM,
  haversineM,
  isValidGridSize,
  kmToMetres,
  metresToKm,
  metresToMiles,
  milesToMetres,
  type DistanceUnit,
  type GridBounds,
} from "./core/geo";
export { scorePoint, unscoredPoint, type ScoredPoint, type SkippedItems } from "./core/score-point";
export { CLICK_SHARE_MAX, clickShareImprovement, clickShareOf, clickShareScore, type ClickShare } from "./core/click-share";
export { averageRank, averageRankBand, foundShare, rankBand, summarizePoints, topShare, type RankBand, type RankedPoint, type RunSummary } from "./core/rank-metrics";
export { buildCompetitorTable, rankCompetitorsAcrossKeywords, topCompetitors, type CompetitorRow } from "./core/competitors";
export {
  computeMomentum,
  diffCompetitorSnapshots,
  fastestGrowing,
  toSnapshotRows,
  type CompetitorChange,
  type CompetitorSnapshot,
  type CompetitorSnapshotRow,
  type Momentum,
  type ProfileSnapshot,
  type SnapshotDiff,
} from "./core/snapshots";
export {
  estimateAiCheck,
  estimateGridScan,
  estimateMonthly,
  estimateProfileRefresh,
  estimateSearchVolume,
  gridTaskCount,
  type BuyMode,
  type CostEstimate,
  type MonthlyEstimate,
} from "./core/cost";
export { assertMicroUsd, formatMicroUsd, usdToMicroUsd } from "./core/money";
export { DEFAULT_SPEND_CAPS, PRODUCTION_DAILY_CAP_MICRO_USD, readSpendCaps, type SpendCaps } from "./config/caps";
export { readLiveGuard, testGuardEnabled, type LiveGuard } from "./config/live-guard";
export { decideSpend, type SpendDecision, type SpendRefusal, type SpendRequest, type SpendSnapshot } from "./core/spend";
export { checkRequest, resolveLimits, type LimitAdjustment, type RequestCheck, type ResolvedLimits } from "./core/limits";
export type { AiAssistantId, DataSource, GeoPoint, GridPoint, MapsResultItem, PointOutcome, PointState, Sighting } from "./ports/domain";
export { AI_ASSISTANT_IDS } from "./ports/domain";
export {
  LocalIntelAccountError,
  LocalIntelAmbiguousSubmitError,
  LocalIntelApiError,
  LocalIntelError,
  LocalIntelNotConfiguredError,
  LocalIntelResponseError,
  LocalIntelRetryableError,
  LocalIntelUnsupportedError,
} from "./ports/errors";
export type { CapabilityState, LocalIntelCapabilities } from "./ports/capabilities";
export type {
  AccountBalance,
  CollectOutcome,
  LocalDataProvider,
  MapsRankRequest,
  SubmitBatchResult,
  SubmitOutcome,
  TaskRef,
} from "./ports/local-data-provider";
export type { HttpRequest, HttpResponse, HttpTransport } from "./ports/transport";
export { getBasemapProvider, getLocalDataProvider, type BasemapProviderDeps, type LocalDataProviderDeps } from "./factory";
export type { BasemapProvider, BasemapView, RenderedBasemap } from "./ports/basemap-provider";
export { NAMES_KEPT_FOR_SCANS, RUN_KIND_GRID, SCAN_JOB } from "./config/scan-settings";
export { ACTIVE_RUN_STATUSES, decideRunVerdict, isTerminalStatus, pollDelayMs, type RunStatus, type Submission } from "./core/scan";
export { requestGridScan, type RequestGridScanDeps, type RequestGridScanResult } from "./jobs/request-scan";
export { runScanStep, type ScanStepDeps, type ScanStepResult } from "./jobs/scan-step";
export {
  createScanRun,
  findReusableRun,
  getLatestRun,
  getRun,
  listRunPoints,
  type PointRecord,
  type RunRecord,
} from "./store/scans";
export { SCAN_DAY_BOUNDS, deleteSubjectData, getSubject, setScanDay, upsertSubject, type SubjectRecord } from "./store/subjects";
export type { LocalIntelDb } from "./store/db";
export { compareRuns, type ComparableRun, type NotComparableReason, type RunComparison, type RunSignature } from "./core/compare";
export { LIVE_TEST_DEFAULTS, largestGridWithin } from "./config/live-guard";
export { readSpendSnapshot } from "./store/spend-snapshot";
export { getBasemap, listBasemapCredits, putBasemap, type BasemapCredit, type StoredBasemap } from "./store/basemaps";
export { dropOldCompetitorNames, getBaselineRun, getFirstFinishedRunAt, listFinishedRuns, listRecentRuns } from "./store/scans";
export { isScanDue, nextScanDate, scanDayFor, staggerDay } from "./core/schedule";
export {
  BASEMAP_KEY_PATTERN,
  HEAT_MAP_VIEW,
  TILE_SIZE,
  basemapKey,
  fitHeatMapView,
  fitMapView,
  metersPerPixel,
  pinPosition,
  pixelDistance,
  scaleBar,
  tileUrl,
  worldPixel,
  type MapTile,
  type MapView,
  type ScaleBar,
} from "./core/map-view";
