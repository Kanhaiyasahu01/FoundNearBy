import type { SpendCaps } from "../config/caps";
import type { LiveGuard } from "../config/live-guard";
import type { Limits } from "../config/limits";
import { GRID_BOUNDS, SCAN_JOB } from "../config/scan-settings";
import { estimateGridScan } from "../core/cost";
import { LocalIntelCoreError } from "../core/errors";
import { buildGrid } from "../core/geo";
import { checkRequest } from "../core/limits";
import type { DataSource } from "../ports/domain";
import type { LocalDataProvider } from "../ports/local-data-provider";
import type { LocalIntelDb } from "../store/db";
import { createScanRun, findReusableRun } from "../store/scans";
import type { SubjectRecord } from "../store/subjects";

/** What requesting a scan needs. Everything is passed in: no globals, no clock, no database import (rule 5). */
export type RequestGridScanDeps = {
  readonly db: LocalIntelDb;
  readonly provider: LocalDataProvider;
  readonly caps: SpendCaps;
  readonly liveGuard: LiveGuard | null;
  /** The limits that apply to this subject, already resolved from the app, plan and subject layers. */
  readonly limits: Limits;
  readonly clock: () => Date;
  readonly newId: () => string;
};

/** The answer. A refusal always carries a sentence the owner can read. */
export type RequestGridScanResult =
  | {
      readonly ok: true;
      readonly runId: string;
      /** True when an identical recent live scan was shown again instead of buying a new one. */
      readonly reused: boolean;
      readonly dataSource: DataSource;
      readonly estimateMicroUsd: number;
    }
  | { readonly ok: false; readonly reason: string; readonly message: string; readonly runId?: string };

/**
 * Opens a scan for one tracked keyword, if it may run. Checks, in order and before any money is touched: the provider can
 * do map rank, the keyword is one the subject tracks, the settings are within the limits, and the grid is valid. It then
 * prices the scan from the active provider's own price table, reuses an identical recent live scan when there is one (no
 * second purchase, rule 31), and otherwise opens the run and reserves its money under the caps. It never calls the provider
 * to buy anything: a job does that.
 */
export async function requestGridScan(
  deps: RequestGridScanDeps,
  input: { readonly appRef: string; readonly subject: SubjectRecord; readonly keyword: string },
): Promise<RequestGridScanResult> {
  const { subject } = input;
  const keyword = input.keyword.trim();
  const dataSource: DataSource = deps.provider.isSandbox ? "sandbox" : "live";

  if (deps.provider.capabilities().mapsRank !== "supported") {
    return { ok: false, reason: "not_available", message: "Map ranking scans are not switched on for this setup." };
  }
  if (keyword === "" || !subject.keywords.includes(keyword)) {
    return { ok: false, reason: "unknown_keyword", message: "That keyword is not one this business tracks." };
  }
  const limitCheck = checkRequest(deps.limits, {
    gridSize: subject.gridSize,
    maxRadiusM: subject.radiusM,
    keywordsPerSubject: subject.keywords.length,
  });
  if (!limitCheck.ok) {
    return { ok: false, reason: "over_limit", message: limitCheck.reasons.join("; ") };
  }

  let points;
  try {
    points = buildGrid(
      { center: { lat: subject.lat, lng: subject.lng }, size: subject.gridSize, radiusM: subject.radiusM },
      { ...GRID_BOUNDS, maxGridSize: deps.limits.gridSize, maxRadiusM: deps.limits.maxRadiusM },
    );
  } catch (error) {
    if (error instanceof LocalIntelCoreError) return { ok: false, reason: "invalid_grid", message: error.message };
    throw error;
  }

  const estimateMicroUsd = estimateGridScan({ gridSize: subject.gridSize, keywords: 1, mode: "standard" }, deps.provider.prices()).microUsd;
  const now = deps.clock();

  if (dataSource === "live") {
    const reusable = await findReusableRun(deps.db, {
      appRef: input.appRef,
      subjectRef: subject.subjectRef,
      keyword,
      gridSize: subject.gridSize,
      radiusM: subject.radiusM,
      center: { lat: subject.lat, lng: subject.lng },
      since: new Date(now.getTime() - SCAN_JOB.reuseWindowMs),
    });
    if (reusable !== null) return { ok: true, runId: reusable.id, reused: true, dataSource, estimateMicroUsd: 0 };
  }

  // A real scan needs the live balance, read just before and outside the database lock. Unreadable means refused.
  let liveBalanceMicroUsd: number | null = null;
  if (dataSource === "live") {
    try {
      liveBalanceMicroUsd = (await deps.provider.accountBalance()).balanceMicroUsd;
    } catch {
      liveBalanceMicroUsd = null;
    }
  }

  const created = await createScanRun(deps.db, {
    appRef: input.appRef,
    subjectRef: subject.subjectRef,
    keyword,
    languageCode: subject.languageCode,
    subjectPlaceId: subject.placeId,
    center: { lat: subject.lat, lng: subject.lng },
    gridSize: subject.gridSize,
    radiusM: subject.radiusM,
    points,
    dataSource,
    estimateMicroUsd,
    liveBalanceMicroUsd,
    scansPerMonth: deps.limits.scansPerMonth,
    caps: deps.caps,
    liveGuard: deps.liveGuard,
    now,
    newId: deps.newId,
  });
  if (!created.ok) {
    return "runId" in created
      ? { ok: false, reason: created.reason, message: created.message, runId: created.runId }
      : { ok: false, reason: created.reason, message: created.message };
  }
  return { ok: true, runId: created.runId, reused: false, dataSource, estimateMicroUsd };
}
