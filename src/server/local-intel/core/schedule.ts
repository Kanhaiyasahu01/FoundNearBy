/**
 * When the agent should scan. One scan per keyword per calendar month (UTC), on a day that depends on the business, so the
 * platform never starts every scan on the 1st at midnight (rule 30). Pure: the caller passes the time.
 */

const STAGGER_DAYS = 27;
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** A small, stable hash of a string (FNV-1a), so the same subject always lands on the same day. */
function hash(text: string): number {
  let h = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME) >>> 0;
  }
  return h >>> 0;
}

/** The day of the month (1 to 27) on which this subject's monthly scan becomes due. Every month has at least 28 days. */
export function staggerDay(subjectRef: string): number {
  return 1 + (hash(subjectRef) % STAGGER_DAYS);
}

const sameUtcMonth = (a: Date, b: Date) => a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth();

/** The day the owner may choose runs from the 1st to the 28th, which every month has. */
const MIN_CHOSEN_DAY = 1;
const MAX_CHOSEN_DAY = 28;

/**
 * The day of the month a subject is scanned on: the day the owner chose (1 to 28), else the staggered day. A chosen day that is not
 * a whole number from 1 to 28 is ignored rather than trusted.
 */
export function scanDayFor(subjectRef: string, preferredDay: number | null | undefined): number {
  const chosen = preferredDay ?? null;
  if (chosen !== null && Number.isInteger(chosen) && chosen >= MIN_CHOSEN_DAY && chosen <= MAX_CHOSEN_DAY) return chosen;
  return staggerDay(subjectRef);
}

type ScheduleParams = {
  readonly now: Date;
  readonly subjectRef: string;
  /** When the latest scan that counts was started, or null if there is none. */
  readonly lastScanAt: Date | null;
  /** The day the owner chose, if any. */
  readonly preferredDay?: number | null;
};

/**
 * Whether a keyword's scan is due now. A keyword that has never been scanned is due at once: the first scan (the baseline every
 * later one is compared with) is made straight after setup, as a leading competitor does, whatever the day of the month. After that, one scan a
 * month: due when today is on or after the subject's day and this keyword has not been scanned yet this month.
 */
export function isScanDue(params: ScheduleParams): boolean {
  if (params.lastScanAt === null) return true;
  if (params.now.getUTCDate() < scanDayFor(params.subjectRef, params.preferredDay)) return false;
  return !sameUtcMonth(params.lastScanAt, params.now);
}

/**
 * The day the next scan is due (midnight UTC): today for a keyword never scanned or whose scan is due now, the chosen day later
 * this month when it has not arrived yet, otherwise that day next month. For telling the owner when to expect the next report.
 */
export function nextScanDate(params: ScheduleParams): Date {
  const today = new Date(Date.UTC(params.now.getUTCFullYear(), params.now.getUTCMonth(), params.now.getUTCDate()));
  if (params.lastScanAt === null) return today;
  const day = scanDayFor(params.subjectRef, params.preferredDay);
  const year = params.now.getUTCFullYear();
  const month = params.now.getUTCMonth();
  if (sameUtcMonth(params.lastScanAt, params.now)) return new Date(Date.UTC(year, month + 1, day));
  if (params.now.getUTCDate() >= day) return today;
  return new Date(Date.UTC(year, month, day));
}
