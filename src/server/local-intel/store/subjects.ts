import type { LocalIntelClient } from "./db";

/** A tracked business, as the module stores it. The host app supplies every field; nothing is defaulted (rule 42). */
export type SubjectRecord = {
  readonly appRef: string;
  readonly subjectRef: string;
  readonly placeId: string;
  readonly lat: number;
  readonly lng: number;
  readonly countryIso: string;
  readonly languageCode: string;
  readonly keywords: readonly string[];
  readonly gridSize: number;
  readonly radiusM: number;
  /**
   * The day of the month (1 to 28) the owner chose for the monthly scan, or null when they have not and the staggered day we pick
   * applies. Optional so a caller that only saves settings need not mention it: `upsertSubject` never changes it, `setScanDay` does.
   */
  readonly scanDay?: number | null;
};

/** The days of the month an owner may choose. Every month has at least 28 days, so a chosen day always exists. */
export const SCAN_DAY_BOUNDS = { min: 1, max: 28 } as const;

type Row = Omit<SubjectRecord, "keywords"> & { keywords: unknown };

function toRecord(row: Row): SubjectRecord {
  const keywords = Array.isArray(row.keywords) ? row.keywords.filter((k): k is string => typeof k === "string") : [];
  return {
    appRef: row.appRef,
    subjectRef: row.subjectRef,
    placeId: row.placeId,
    lat: row.lat,
    lng: row.lng,
    countryIso: row.countryIso,
    languageCode: row.languageCode,
    keywords,
    gridSize: row.gridSize,
    radiusM: row.radiusM,
    scanDay: row.scanDay,
  };
}

/**
 * Sets the day of the month the owner wants the monthly scan on (1 to 28), or null to go back to the staggered day. Returns false
 * when there is no such subject, and refuses any other day. Scoped by `appRef` (rule 4). Saving settings never touches this.
 */
export async function setScanDay(db: LocalIntelClient, appRef: string, subjectRef: string, day: number | null): Promise<boolean> {
  if (day !== null && (!Number.isInteger(day) || day < SCAN_DAY_BOUNDS.min || day > SCAN_DAY_BOUNDS.max)) {
    throw new RangeError(`the scan day must be a whole number from ${SCAN_DAY_BOUNDS.min} to ${SCAN_DAY_BOUNDS.max}`);
  }
  const result = await db.localIntelSubject.updateMany({ where: { appRef, subjectRef }, data: { scanDay: day } });
  return result.count > 0;
}

/** Creates or replaces one subject's settings (never its chosen scan day). Always scoped by `appRef` (rule 4). */
export async function upsertSubject(db: LocalIntelClient, subject: SubjectRecord): Promise<SubjectRecord> {
  const data = {
    placeId: subject.placeId,
    lat: subject.lat,
    lng: subject.lng,
    countryIso: subject.countryIso,
    languageCode: subject.languageCode,
    keywords: [...subject.keywords],
    gridSize: subject.gridSize,
    radiusM: subject.radiusM,
  };
  const row = await db.localIntelSubject.upsert({
    where: { appRef_subjectRef: { appRef: subject.appRef, subjectRef: subject.subjectRef } },
    create: { appRef: subject.appRef, subjectRef: subject.subjectRef, ...data },
    update: data,
  });
  return toRecord(row);
}

/** One subject, or null. Another app's subject with the same reference is never returned. */
export async function getSubject(db: LocalIntelClient, appRef: string, subjectRef: string): Promise<SubjectRecord | null> {
  const row = await db.localIntelSubject.findUnique({ where: { appRef_subjectRef: { appRef, subjectRef } } });
  return row === null ? null : toRecord(row);
}

/**
 * Deletes everything held for one subject: its settings, runs, points and ledger rows (rule 36). Points and ledger rows
 * go with their runs. Returns the number of runs removed.
 */
export async function deleteSubjectData(db: LocalIntelClient, appRef: string, subjectRef: string): Promise<number> {
  const runs = await db.localIntelRun.deleteMany({ where: { appRef, subjectRef } });
  await db.localIntelLedger.deleteMany({ where: { appRef, subjectRef } });
  await db.localIntelSubject.deleteMany({ where: { appRef, subjectRef } });
  return runs.count;
}
