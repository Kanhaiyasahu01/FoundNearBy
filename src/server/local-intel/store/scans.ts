import type { SpendCaps } from "../config/caps";
import type { LiveGuard } from "../config/live-guard";
import { METHODOLOGY_VERSION } from "../config/methodology";
import { RUN_KIND_GRID } from "../config/scan-settings";
import { correlationKey, ACTIVE_RUN_STATUSES, SUBMISSIONS, type RunStatus, type Submission } from "../core/scan";
import { decideSpend, type SpendRefusal } from "../core/spend";
import type { DataSource, GeoPoint, GridPoint, PointState, Sighting } from "../ports/domain";
import type { SubmitOutcome } from "../ports/local-data-provider";
import type { Json, LocalIntelClient, LocalIntelDb } from "./db";
import { lockSpend, readSpendSnapshot, utcMonthStart } from "./spend-snapshot";

/** Everything needed to open one scan and set its money aside. */
export type CreateScanRunInput = {
  readonly appRef: string;
  readonly subjectRef: string;
  readonly keyword: string;
  readonly languageCode: string;
  readonly subjectPlaceId: string;
  readonly center: GeoPoint;
  readonly gridSize: number;
  readonly radiusM: number;
  readonly points: readonly GridPoint[];
  readonly dataSource: DataSource;
  readonly estimateMicroUsd: number;
  /** The live account balance read just before, or null if it could not be read (a real scan is then refused). */
  readonly liveBalanceMicroUsd: number | null;
  /** Live scans per subject and keyword allowed in a calendar month. Sandbox scans are not limited. */
  readonly scansPerMonth: number;
  readonly caps: SpendCaps;
  readonly liveGuard: LiveGuard | null;
  readonly now: Date;
  readonly newId: () => string;
};

/** The answer to opening a scan. A refusal says why, in words the screen can show. */
export type CreateScanRunResult =
  | { readonly ok: true; readonly runId: string }
  | { readonly ok: false; readonly reason: "already_running"; readonly runId: string; readonly message: string }
  | { readonly ok: false; readonly reason: "scan_limit"; readonly message: string }
  | { readonly ok: false; readonly reason: SpendRefusal; readonly message: string };

/**
 * Opens a scan and reserves its money in one transaction under the spend lock, so two clicks cannot both fit under a cap
 * (rule 26). Refuses if the same keyword is already being scanned for this subject, if the month's live scans for it are used
 * up, or if the spend decision says no. The points are created in the same step, each with its unique correlation key.
 */
export async function createScanRun(db: LocalIntelDb, input: CreateScanRunInput): Promise<CreateScanRunResult> {
  return db.$transaction(
    async (tx): Promise<CreateScanRunResult> => {
      await lockSpend(tx);

      const active = await tx.localIntelRun.findFirst({
        where: {
          appRef: input.appRef,
          subjectRef: input.subjectRef,
          kind: RUN_KIND_GRID,
          keyword: input.keyword,
          dataSource: input.dataSource,
          status: { in: [...ACTIVE_RUN_STATUSES] },
        },
        select: { id: true },
      });
      if (active !== null) {
        return { ok: false, reason: "already_running", runId: active.id, message: "A scan for this keyword is already in progress." };
      }

      if (input.dataSource === "live") {
        const usedThisMonth = await tx.localIntelRun.count({
          where: {
            appRef: input.appRef,
            subjectRef: input.subjectRef,
            kind: RUN_KIND_GRID,
            keyword: input.keyword,
            dataSource: "live",
            createdAt: { gte: utcMonthStart(input.now) },
            NOT: { status: "FAILED", chargedMicroUsd: 0 },
          },
        });
        if (usedThisMonth >= input.scansPerMonth) {
          return { ok: false, reason: "scan_limit", message: "The real scans allowed this month for this keyword have been used." };
        }
      }

      const snapshot = await readSpendSnapshot(tx, { appRef: input.appRef, subjectRef: input.subjectRef, now: input.now });
      const decision = decideSpend(
        {
          subjectRef: input.subjectRef,
          dataSource: input.dataSource,
          estimateMicroUsd: input.estimateMicroUsd,
          pointCount: input.points.length,
          liveBalanceMicroUsd: input.liveBalanceMicroUsd,
        },
        snapshot,
        input.caps,
        input.liveGuard,
      );
      if (!decision.ok) return { ok: false, reason: decision.reason, message: decision.message };

      const runId = input.newId();
      await tx.localIntelRun.create({
        data: {
          id: runId,
          appRef: input.appRef,
          subjectRef: input.subjectRef,
          kind: RUN_KIND_GRID,
          keyword: input.keyword,
          languageCode: input.languageCode,
          subjectPlaceId: input.subjectPlaceId,
          centerLat: input.center.lat,
          centerLng: input.center.lng,
          gridSize: input.gridSize,
          radiusM: input.radiusM,
          dataSource: input.dataSource,
          status: "QUEUED",
          estimateMicroUsd: input.dataSource === "live" ? input.estimateMicroUsd : 0,
          methodologyVersion: METHODOLOGY_VERSION,
          createdAt: input.now,
        },
      });
      await tx.localIntelGridPoint.createMany({
        data: input.points.map((p) => ({
          runId,
          row: p.row,
          col: p.col,
          lat: p.lat,
          lng: p.lng,
          correlationKey: correlationKey(runId, input.keyword, p.row, p.col),
        })),
      });
      await tx.localIntelLedger.create({
        data: {
          appRef: input.appRef,
          subjectRef: input.subjectRef,
          runId,
          kind: "RESERVE",
          amountMicroUsd: input.dataSource === "live" ? input.estimateMicroUsd : 0,
          dataSource: input.dataSource,
          createdAt: input.now,
        },
      });
      return { ok: true, runId };
    },
    { timeout: 20_000 },
  );
}

/** A run as the job and the screens read it. */
export type RunRecord = {
  readonly id: string;
  readonly appRef: string;
  readonly subjectRef: string;
  readonly keyword: string;
  readonly languageCode: string;
  readonly subjectPlaceId: string;
  readonly gridSize: number;
  readonly radiusM: number;
  readonly centerLat: number;
  readonly centerLng: number;
  readonly dataSource: DataSource;
  readonly status: RunStatus;
  readonly estimateMicroUsd: number;
  readonly chargedMicroUsd: number;
  readonly settledAt: Date | null;
  readonly methodologyVersion: number;
  readonly pollRound: number;
  readonly error: string | null;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly finishedAt: Date | null;
};

type RunRow = Omit<RunRecord, "dataSource" | "status"> & { dataSource: string; status: string };

const toRun = (row: RunRow): RunRecord => ({ ...row, dataSource: row.dataSource === "live" ? "live" : "sandbox", status: row.status as RunStatus });

/** One run, scoped by `appRef` so another app's run is never returned (rule 4). */
export async function getRun(db: LocalIntelClient, appRef: string, runId: string): Promise<RunRecord | null> {
  const row = await db.localIntelRun.findFirst({ where: { id: runId, appRef } });
  return row === null ? null : toRun(row);
}

/** The newest run of a subject and keyword for one data source, or null. Sandbox and live are never mixed (rule 17). */
export async function getLatestRun(
  db: LocalIntelClient,
  params: { appRef: string; subjectRef: string; keyword: string; dataSource: DataSource },
): Promise<RunRecord | null> {
  const row = await db.localIntelRun.findFirst({
    where: { ...params, kind: RUN_KIND_GRID },
    orderBy: { createdAt: "desc" },
  });
  return row === null ? null : toRun(row);
}

/** The newest runs of a subject for one data source, newest first, so the screen can show a short history and the cost of each. */
export async function listRecentRuns(
  db: LocalIntelClient,
  params: { appRef: string; subjectRef: string; dataSource: DataSource; take: number },
): Promise<RunRecord[]> {
  const rows = await db.localIntelRun.findMany({
    where: { appRef: params.appRef, subjectRef: params.subjectRef, kind: RUN_KIND_GRID, dataSource: params.dataSource },
    orderBy: { createdAt: "desc" },
    take: params.take,
  });
  return rows.map(toRun);
}

/**
 * The newest finished scans (succeeded or partial) of one keyword created before `before`, newest first. A monthly report uses
 * the first as "latest" and the second as "previous", so a scan started after the reported month never leaks into it.
 */
export async function listFinishedRuns(
  db: LocalIntelClient,
  params: { appRef: string; subjectRef: string; keyword: string; dataSource: DataSource; before: Date; take: number },
): Promise<RunRecord[]> {
  const { before, take, ...scope } = params;
  const rows = await db.localIntelRun.findMany({
    where: { ...scope, kind: RUN_KIND_GRID, status: { in: ["SUCCEEDED", "PARTIAL"] }, createdAt: { lt: before } },
    orderBy: { createdAt: "desc" },
    take,
  });
  return rows.map(toRun);
}

/**
 * When the first finished scan of any keyword of a subject was made, or null when there is none. It decides how far back a past
 * report can be opened: a month before the first scan has no heat map to show.
 */
export async function getFirstFinishedRunAt(
  db: LocalIntelClient,
  params: { appRef: string; subjectRef: string; dataSource: DataSource },
): Promise<Date | null> {
  const row = await db.localIntelRun.findFirst({
    where: { ...params, kind: RUN_KIND_GRID, status: { in: ["SUCCEEDED", "PARTIAL"] } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  return row?.createdAt ?? null;
}

/**
 * The first finished scan of a keyword, the "before" of before and after. Only scans that scored something count. Returns
 * null when there is none, and the caller drops it if it is the same run as the latest.
 */
export async function getBaselineRun(
  db: LocalIntelClient,
  params: { appRef: string; subjectRef: string; keyword: string; dataSource: DataSource },
): Promise<RunRecord | null> {
  const row = await db.localIntelRun.findFirst({
    where: { ...params, kind: RUN_KIND_GRID, status: { in: ["SUCCEEDED", "PARTIAL"] } },
    orderBy: { createdAt: "asc" },
  });
  return row === null ? null : toRun(row);
}

/** A recent finished-or-running run for the same scan, so an identical live scan is shown again, not bought again (rule 31). */
export async function findReusableRun(
  db: LocalIntelClient,
  params: { appRef: string; subjectRef: string; keyword: string; gridSize: number; radiusM: number; center: GeoPoint; since: Date },
): Promise<RunRecord | null> {
  const row = await db.localIntelRun.findFirst({
    where: {
      appRef: params.appRef,
      subjectRef: params.subjectRef,
      kind: RUN_KIND_GRID,
      keyword: params.keyword,
      dataSource: "live",
      gridSize: params.gridSize,
      radiusM: params.radiusM,
      centerLat: params.center.lat,
      centerLng: params.center.lng,
      status: { in: ["SUCCEEDED", "PARTIAL"] },
      createdAt: { gte: params.since },
    },
    orderBy: { createdAt: "desc" },
  });
  return row === null ? null : toRun(row);
}

/** A point as read for submitting, collecting and drawing. */
export type PointRecord = {
  readonly id: string;
  readonly row: number;
  readonly col: number;
  readonly lat: number;
  readonly lng: number;
  readonly correlationKey: string;
  readonly taskRef: string | null;
  readonly submission: Submission;
  readonly state: PointState;
  readonly rank: number | null;
  readonly sightings: readonly Sighting[];
  readonly note: string | null;
};

type PointRow = Omit<PointRecord, "state" | "sightings" | "submission"> & { state: string; submission: string; sightings: unknown };

function toPoint(row: PointRow): PointRecord {
  const state: PointState = row.state === "ok" || row.state === "failed" || row.state === "unavailable" ? row.state : "pending";
  const submission = (SUBMISSIONS as readonly string[]).includes(row.submission) ? (row.submission as Submission) : "pending";
  return { ...row, state, submission, sightings: Array.isArray(row.sightings) ? (row.sightings as Sighting[]) : [] };
}

const POINT_SELECT = {
  id: true,
  row: true,
  col: true,
  lat: true,
  lng: true,
  correlationKey: true,
  taskRef: true,
  submission: true,
  state: true,
  rank: true,
  sightings: true,
  note: true,
} as const;

/** All points of a run, in grid order. A run has at most one grid of points, so this is bounded by the largest grid. */
export async function listRunPoints(db: LocalIntelClient, runId: string): Promise<PointRecord[]> {
  const rows = await db.localIntelGridPoint.findMany({ where: { runId }, orderBy: [{ row: "asc" }, { col: "asc" }], select: POINT_SELECT });
  return rows.map(toPoint);
}

/** Points that are submitted and still waiting for a result. */
export async function listCollectablePoints(db: LocalIntelClient, runId: string): Promise<PointRecord[]> {
  const rows = await db.localIntelGridPoint.findMany({
    where: { runId, submission: "submitted", state: "pending", taskRef: { not: null } },
    orderBy: [{ row: "asc" }, { col: "asc" }],
    select: POINT_SELECT,
  });
  return rows.map(toPoint);
}

/**
 * Atomically claims the points that have not been submitted, marking them `submitting`, and returns only those. Two workers
 * running the same step can never both claim a point, so no point is submitted twice (rule 27).
 */
export async function claimPendingPoints(db: LocalIntelClient, runId: string): Promise<PointRecord[]> {
  const claimed = await db.$queryRawUnsafe<{ id: string }[]>(
    `UPDATE "LocalIntelGridPoint" SET "submission" = 'submitting', "updatedAt" = now() WHERE "runId" = $1 AND "submission" = 'pending' RETURNING "id"`,
    runId,
  );
  if (claimed.length === 0) return [];
  const rows = await db.localIntelGridPoint.findMany({
    where: { id: { in: claimed.map((c) => c.id) } },
    orderBy: [{ row: "asc" }, { col: "asc" }],
    select: POINT_SELECT,
  });
  return rows.map(toPoint);
}

/**
 * Records what a submit returned, in one transaction, before anything else happens: the task reference of every accepted
 * point, the reason for a refusal, the points to try again later, and the money the provider reported charging.
 */
export async function recordSubmitOutcomes(
  db: LocalIntelDb,
  params: { runId: string; outcomes: readonly SubmitOutcome[]; reportedCostMicroUsd: number },
): Promise<void> {
  await db.$transaction(async (tx) => {
    for (const outcome of params.outcomes) {
      const where = { runId_correlationKey: { runId: params.runId, correlationKey: outcome.correlationKey } };
      if (outcome.status === "accepted") {
        await tx.localIntelGridPoint.update({ where, data: { taskRef: outcome.taskRef, submission: "submitted" } });
      } else if (outcome.status === "not_submitted") {
        await tx.localIntelGridPoint.update({ where, data: { submission: "pending", note: outcome.reason.slice(0, 200) } });
      } else if (outcome.status === "rejected") {
        await tx.localIntelGridPoint.update({ where, data: { submission: "rejected", state: "failed", note: outcome.reason.slice(0, 200) } });
      } else {
        await tx.localIntelGridPoint.update({ where, data: { submission: "unknown", state: "failed", note: outcome.reason.slice(0, 200) } });
      }
    }
    if (params.reportedCostMicroUsd > 0) {
      await tx.localIntelRun.update({ where: { id: params.runId }, data: { chargedMicroUsd: { increment: params.reportedCostMicroUsd } } });
    }
  });
}

/**
 * Clears competitor names and addresses from every finished scan of one keyword except the newest `keep`, leaving every
 * rank, pin, rating, review count and place id as it was. Safe to repeat: scans with no names left are untouched. Returns how
 * many points it changed. Scoped by app, subject, keyword and data source, so nothing else is touched.
 */
export async function dropOldCompetitorNames(
  db: LocalIntelDb,
  params: { appRef: string; subjectRef: string; keyword: string; dataSource: DataSource; keep: number },
): Promise<number> {
  const { keep, ...scope } = params;
  const older = await db.localIntelRun.findMany({
    where: { ...scope, kind: RUN_KIND_GRID, status: { in: ["SUCCEEDED", "PARTIAL"] } },
    orderBy: { createdAt: "desc" },
    skip: keep,
    select: { id: true },
  });
  if (older.length === 0) return 0;
  return db.$executeRawUnsafe(
    `UPDATE "LocalIntelGridPoint"
        SET "sightings" = (
          SELECT COALESCE(jsonb_agg(elem || '{"title":null,"address":null}'::jsonb), '[]'::jsonb)
            FROM jsonb_array_elements("sightings") AS elem
        )
      WHERE "runId" = ANY($1::text[])
        AND "sightings" IS NOT NULL
        AND jsonb_typeof("sightings") = 'array'
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements("sightings") AS e
           WHERE e->>'title' IS NOT NULL OR e->>'address' IS NOT NULL
        )`,
    older.map((run) => run.id),
  );
}

/** Releases points that were claimed but never recorded (a crash mid-submit): they may or may not exist at the provider, so they are never resubmitted. */
export async function failStuckSubmitting(db: LocalIntelClient, runId: string, olderThan: Date): Promise<number> {
  const result = await db.localIntelGridPoint.updateMany({
    where: { runId, submission: "submitting", updatedAt: { lt: olderThan } },
    data: { submission: "unknown", state: "failed", note: "submit outcome unknown after a restart; not resubmitted to avoid buying twice" },
  });
  return result.count;
}

/** What a collected point is stored as. */
export type CollectedPoint = {
  readonly state: PointState;
  readonly rank: number | null;
  readonly sightings: readonly Sighting[];
  readonly skipped: Json | null;
  readonly note: string | null;
  readonly now: Date;
};

/** Stores one point's result. */
export async function recordCollectedPoint(db: LocalIntelClient, pointId: string, result: CollectedPoint): Promise<void> {
  await db.localIntelGridPoint.update({
    where: { id: pointId },
    data: {
      state: result.state,
      rank: result.rank,
      sightings: result.sightings as unknown as Json,
      skipped: result.skipped ?? undefined,
      note: result.note,
      collectedAt: result.now,
    },
  });
}

/** Closes every point still waiting, with a reason, so a run that is given up on shows its partial result (rule 28). */
export async function failWaitingPoints(db: LocalIntelClient, runId: string, note: string): Promise<void> {
  await db.localIntelGridPoint.updateMany({
    where: { runId, OR: [{ submission: { in: ["pending", "submitting"] } }, { submission: "submitted", state: "pending" }] },
    data: { state: "failed", note },
  });
}

/** Moves a run to a status that is not final, noting when it started. */
export async function setRunStatus(db: LocalIntelClient, runId: string, status: RunStatus, startedAt?: Date): Promise<void> {
  await db.localIntelRun.update({ where: { id: runId }, data: { status, ...(startedAt ? { startedAt } : {}) } });
}

/** Counts a polling round and returns the new round number, so each round's job has its own key. */
export async function nextPollRound(db: LocalIntelClient, runId: string): Promise<number> {
  const row = await db.localIntelRun.update({ where: { id: runId }, data: { pollRound: { increment: 1 } }, select: { pollRound: true } });
  return row.pollRound;
}

/**
 * Closes a run once: sets its final status, settles its money (the charge becomes final and the unused reservation is
 * released) and writes the SETTLE ledger row. Safe to call twice; the second call changes nothing.
 */
export async function finalizeRun(
  db: LocalIntelDb,
  params: { run: RunRecord; status: Extract<RunStatus, "SUCCEEDED" | "PARTIAL" | "FAILED" | "CANCELLED">; error: string | null; now: Date },
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const closed = await tx.localIntelRun.updateMany({
      where: { id: params.run.id, settledAt: null },
      data: { status: params.status, error: params.error, finishedAt: params.now, settledAt: params.now },
    });
    if (closed.count === 0) return false;
    const fresh = await tx.localIntelRun.findUnique({ where: { id: params.run.id }, select: { chargedMicroUsd: true } });
    await tx.localIntelLedger.create({
      data: {
        appRef: params.run.appRef,
        subjectRef: params.run.subjectRef,
        runId: params.run.id,
        kind: "SETTLE",
        amountMicroUsd: fresh?.chargedMicroUsd ?? 0,
        dataSource: params.run.dataSource,
        createdAt: params.now,
      },
    });
    return true;
  });
}
