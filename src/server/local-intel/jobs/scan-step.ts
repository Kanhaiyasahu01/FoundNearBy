import { NAMES_KEPT_FOR_SCANS, SCAN_JOB } from "../config/scan-settings";
import { LocalIntelCoreError } from "../core/errors";
import { decideRunVerdict, isPastGiveUp, isTerminalStatus, pollDelayMs, type RunStatus } from "../core/scan";
import { scorePoint } from "../core/score-point";
import type { Sighting } from "../ports/domain";
import { LocalIntelAccountError, LocalIntelUnsupportedError } from "../ports/errors";
import type { LocalDataProvider } from "../ports/local-data-provider";
import type { LocalIntelDb } from "../store/db";
import {
  claimPendingPoints,
  dropOldCompetitorNames,
  failStuckSubmitting,
  failWaitingPoints,
  finalizeRun,
  getRun,
  listCollectablePoints,
  listRunPoints,
  nextPollRound,
  recordCollectedPoint,
  recordSubmitOutcomes,
  setRunStatus,
  type PointRecord,
  type RunRecord,
} from "../store/scans";

/** What one step needs. Everything is passed in (rule 5). */
export type ScanStepDeps = {
  readonly db: LocalIntelDb;
  readonly provider: LocalDataProvider;
  readonly clock: () => Date;
  /**
   * Whether competitor names and addresses may be stored. Off until the owner accepts the storage decision (rule 21): then
   * only place ids and numbers are kept. Sample (sandbox) data is not real, so the host may switch it on for that.
   */
  readonly storeCompetitorIdentity: boolean;
  /** Structured events (rule 35): names and ids only, never payloads or secrets. */
  readonly log?: (event: string, fields: Record<string, string | number | boolean | null>) => void;
};

/** What a step tells the caller. */
export type ScanStepResult = {
  /** True once the run is closed and nothing more will happen. */
  readonly finished: boolean;
  readonly status: RunStatus;
  /** When not finished: how long to wait before the next step. */
  readonly pollInMs: number | null;
  /** The polling round just queued, for a unique job key. */
  readonly round: number;
  /** Set when the provider's account (login, funds, limits) stopped the run, so the caller can alert. */
  readonly alert: "account" | null;
};

const NOT_FOUND: ScanStepResult = { finished: true, status: "FAILED", pollInMs: null, round: 0, alert: null };

/** Runs `work` over `items` with at most `size` in flight at once. */
async function inBatches<T>(items: readonly T[], size: number, work: (item: T) => Promise<void>): Promise<void> {
  for (let at = 0; at < items.length; at += size) {
    await Promise.all(items.slice(at, at + size).map(work));
  }
}

const sightingForStorage = (s: Sighting, keepIdentity: boolean): Sighting =>
  keepIdentity ? s : { ...s, title: null, address: null };

/**
 * One resumable step of a scan. Safe to run twice and safe if a worker dies half-way: points are claimed atomically before
 * they are submitted, so none is submitted twice; a point claimed but never recorded is later treated as unknown and never
 * resubmitted; every accepted task reference and its reported cost are saved in one transaction before anything else.
 * It submits what is not yet submitted, collects what is ready, and then either closes the run (settling its money) or asks
 * to be called again. A run still open after the give-up time is closed with what it has.
 */
export async function runScanStep(deps: ScanStepDeps, input: { readonly appRef: string; readonly runId: string }): Promise<ScanStepResult> {
  const { db, provider } = deps;
  const log = deps.log ?? (() => undefined);
  const run = await getRun(db, input.appRef, input.runId);
  if (run === null) return NOT_FOUND;
  if (isTerminalStatus(run.status)) return { finished: true, status: run.status, pollInMs: null, round: run.pollRound, alert: null };

  const now = deps.clock();
  if (run.startedAt === null) {
    await setRunStatus(db, run.id, "SUBMITTING", now);
    log("local_intel.run.started", { runId: run.id, kind: "grid", dataSource: run.dataSource });
  }
  // Mutated from inside the collection callbacks, so it lives in one object rather than in captured variables.
  const outcome: { alert: ScanStepResult["alert"]; error: string | null } = { alert: null, error: null };

  await failStuckSubmitting(db, run.id, new Date(now.getTime() - SCAN_JOB.stuckSubmittingMs));

  // 1. Submit what has not been submitted.
  const claimed = await claimPendingPoints(db, run.id);
  if (claimed.length > 0) {
    try {
      const result = await provider.submitMapsRank(
        claimed.map((p) => ({
          subjectRef: run.subjectRef,
          correlationKey: p.correlationKey,
          keyword: run.keyword,
          languageCode: run.languageCode,
          point: { lat: p.lat, lng: p.lng },
        })),
      );
      await recordSubmitOutcomes(db, { runId: run.id, outcomes: result.outcomes, reportedCostMicroUsd: result.reportedCostMicroUsd });
      if (result.haltedByAccountError) {
        outcome.alert = "account";
        outcome.error = "account_problem";
      }
    } catch (caught) {
      const nothingBought =
        caught instanceof LocalIntelAccountError || caught instanceof LocalIntelUnsupportedError || caught instanceof LocalIntelCoreError;
      if (!nothingBought) throw caught; // the claimed points become "unknown" later and are never resubmitted
      const account = caught instanceof LocalIntelAccountError;
      outcome.alert = account ? "account" : null;
      outcome.error = account ? "account_problem" : "not_available";
      await failWaitingPoints(db, run.id, account ? "the provider account stopped this scan" : "this scan could not be sent");
    }
  }
  await setRunStatus(db, run.id, "COLLECTING");

  // 2. Collect what is ready.
  if (outcome.error === null) {
    const collectable = await listCollectablePoints(db, run.id);
    await inBatches(collectable, SCAN_JOB.collectConcurrency, async (point) => {
      const halted = await collectOne(deps, run, point);
      if (halted) {
        outcome.alert = "account";
        outcome.error = "account_problem";
      }
    });
    if (outcome.error !== null) await failWaitingPoints(db, run.id, "the provider account stopped this scan");
  }

  // 3. Close the run, or ask to be called again.
  let points = await listRunPoints(db, run.id);
  let verdict = decideRunVerdict(points);
  // The clock starts when the scan starts working. `run` was read before this step marked it started, so a first step counts from now.
  if (verdict === "IN_PROGRESS" && isPastGiveUp(run.startedAt ?? now, now)) {
    await failWaitingPoints(db, run.id, "gave up waiting for the provider");
    outcome.error = outcome.error ?? "gave_up_waiting";
    points = await listRunPoints(db, run.id);
    verdict = decideRunVerdict(points);
  }
  if (verdict !== "IN_PROGRESS") {
    await finalizeRun(db, { run, status: verdict, error: outcome.error, now });
    if (deps.storeCompetitorIdentity && (verdict === "SUCCEEDED" || verdict === "PARTIAL")) {
      // Names are kept for the newest scans only. A failure here must never undo a finished scan: the next scan tries again.
      try {
        const cleared = await dropOldCompetitorNames(db, {
          appRef: run.appRef,
          subjectRef: run.subjectRef,
          keyword: run.keyword,
          dataSource: run.dataSource,
          keep: NAMES_KEPT_FOR_SCANS,
        });
        if (cleared > 0) log("local_intel.names.cleared", { runId: run.id, points: cleared });
      } catch {
        log("local_intel.names.clear_failed", { runId: run.id });
      }
    }
    log(verdict === "FAILED" ? "local_intel.run.failed" : "local_intel.run.finished", {
      runId: run.id,
      kind: "grid",
      dataSource: run.dataSource,
      status: verdict,
      points: points.length,
    });
    return { finished: true, status: verdict, pollInMs: null, round: run.pollRound, alert: outcome.alert };
  }
  const round = await nextPollRound(db, run.id);
  return { finished: false, status: "COLLECTING", pollInMs: pollDelayMs(round - 1), round, alert: outcome.alert };
}

/** Collects one point. Returns true if the account stopped the run. A point that is not ready, or whose read failed for a passing reason, waits for the next round. */
async function collectOne(deps: ScanStepDeps, run: RunRecord, point: PointRecord): Promise<boolean> {
  if (point.taskRef === null) return false;
  try {
    const result = await deps.provider.collectMapsRank(point.taskRef);
    if (result.status === "not_ready") return false;
    if (result.status === "failed") {
      await recordCollectedPoint(deps.db, point.id, { state: "failed", rank: null, sightings: [], skipped: null, note: result.reason.slice(0, 200), now: deps.clock() });
      return false;
    }
    const scored = scorePoint(result.items, run.subjectPlaceId);
    await recordCollectedPoint(deps.db, point.id, {
      state: "ok",
      rank: scored.outcome.rank,
      sightings: scored.outcome.sightings.map((s) => sightingForStorage(s, deps.storeCompetitorIdentity)),
      skipped: { ...scored.skipped },
      note: null,
      now: deps.clock(),
    });
    return false;
  } catch (caught) {
    return caught instanceof LocalIntelAccountError;
  }
}
