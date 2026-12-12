/** How often the Pilot daily cadence may re-run per business (24h). */
export const PILOT_DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;

/**
 * True when this business is due for another Pilot daily run.
 */
export function isPilotDailyDue(
  lastPilotDailyAt: Date | null,
  now: Date = new Date()
): boolean {
  if (!lastPilotDailyAt) return true;
  return now.getTime() - lastPilotDailyAt.getTime() >= PILOT_DAILY_INTERVAL_MS;
}
