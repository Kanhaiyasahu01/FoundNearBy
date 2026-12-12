/**
 * What an owner is told when a scan is refused. While testing (the test profile) the exact reason is shown, so the numbers
 * can be checked. In production the owner sees a short, friendly sentence and never a cap, a budget or a balance: those are
 * the platform's business, and they are logged instead.
 */

const FRIENDLY: Record<string, string> = {
  scan_limit: "You have used this month's map scans for this keyword. The next one opens next month.",
  monthly_cap: "You have used this month's map scans. The next ones open next month.",
  daily_cap: "Map scans are very busy right now. Please try again a little later.",
  live_not_enabled: "Map scans are not available right now. Please try again later.",
  live_paused: "Map scans are not available right now. Please try again later.",
  live_balance_low: "Map scans are not available right now. Please try again later.",
  live_balance_unknown: "Map scans are not available right now. Please try again later.",
  live_test_budget: "Map scans are not available right now. Please try again later.",
  live_test_points: "Choose a smaller grid and try again.",
  live_subject_not_allowed: "Map scans are not available for this business yet.",
  not_available: "Map scans are not available right now. Please try again later.",
};

/** The sentence to show for a refusal. Falls back to the module's own message for reasons that are about the owner's input. */
export function ownerMessage(reason: string, detail: string, testMode: boolean): string {
  if (testMode) return detail;
  return FRIENDLY[reason] ?? detail;
}
