import type { SpendSnapshot } from "../core/spend";
import type { LocalIntelClient, LocalIntelTx } from "./db";

/**
 * What a run counts for while it is open or settled: the reservation (or what was charged, if that is more) until it is
 * settled, then exactly what was charged. Written as SQL because Prisma cannot sum a CASE.
 */
const COUNTED_MICRO_USD =
  'CASE WHEN "settledAt" IS NOT NULL THEN "chargedMicroUsd" ELSE GREATEST("estimateMicroUsd", "chargedMicroUsd") END';

/** Start of the UTC calendar month containing `now`. */
export function utcMonthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Start of the UTC day containing `now`. */
export function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

type SumRow = { total: bigint | number | null };

const asNumber = (rows: SumRow[]): number => Number(rows[0]?.total ?? 0);

/**
 * The spend so far, from live runs only (sandbox spend is zero and never counts). To decide a purchase it must be called
 * inside the transaction that holds the spend lock, so the numbers cannot change before the reservation is recorded; to
 * show the numbers on a screen it can be called on the plain client.
 */
export async function readSpendSnapshot(tx: LocalIntelClient, params: { appRef: string; subjectRef: string; now: Date }): Promise<SpendSnapshot> {
  const monthStart = utcMonthStart(params.now);
  const dayStart = utcDayStart(params.now);
  const [subjectMonth, platformDay, liveTest] = await Promise.all([
    tx.$queryRawUnsafe<SumRow[]>(
      `SELECT COALESCE(SUM(${COUNTED_MICRO_USD}), 0) AS total FROM "LocalIntelRun" WHERE "dataSource" = 'live' AND "appRef" = $1 AND "subjectRef" = $2 AND "createdAt" >= $3`,
      params.appRef,
      params.subjectRef,
      monthStart,
    ),
    tx.$queryRawUnsafe<SumRow[]>(
      `SELECT COALESCE(SUM(${COUNTED_MICRO_USD}), 0) AS total FROM "LocalIntelRun" WHERE "dataSource" = 'live' AND "createdAt" >= $1`,
      dayStart,
    ),
    tx.$queryRawUnsafe<SumRow[]>(`SELECT COALESCE(SUM(${COUNTED_MICRO_USD}), 0) AS total FROM "LocalIntelRun" WHERE "dataSource" = 'live'`),
  ]);
  return {
    subjectMonthMicroUsd: asNumber(subjectMonth),
    platformDayMicroUsd: asNumber(platformDay),
    liveTestMicroUsd: asNumber(liveTest),
  };
}

/** Takes the one lock that serialises every reservation, held until the transaction ends. */
export async function lockSpend(tx: LocalIntelTx): Promise<void> {
  await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(hashtext('local_intel.spend'))");
}
