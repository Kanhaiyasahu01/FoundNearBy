/**
 * Owner-facing copy for review SLA / Planned (pure; safe for unit tests).
 */

import type { ReviewReplySlaSnapshot } from "@/server/reputation/sla-types";
import type { ReviewsSyncPlan } from "@/server/reputation/planned-types";

export type { ReviewReplySlaSnapshot } from "@/server/reputation/sla-types";
export type { ReviewsSyncPlan } from "@/server/reputation/planned-types";

/** Owner-facing age copy; never claims a Google notification SLA. */
export function formatReviewReplySlaLine(
  sla: ReviewReplySlaSnapshot
): string | null {
  if (sla.awaitingCount === 0) return null;
  const age =
    sla.oldestAwaitingAgeMinutes == null
      ? null
      : sla.oldestAwaitingAgeMinutes < 60
        ? `${sla.oldestAwaitingAgeMinutes}m`
        : `${Math.floor(sla.oldestAwaitingAgeMinutes / 60)}h`;
  const countLabel =
    sla.awaitingCount === 1
      ? "1 reply waiting"
      : `${sla.awaitingCount} replies waiting`;
  return age ? `${countLabel} · oldest ${age}` : countLabel;
}

/** Short Planned-section sentence for the workboard. */
export function formatReviewsSyncPlanLine(plan: ReviewsSyncPlan): string {
  if (!plan.connected) {
    return "Connect Google to check reviews on a schedule (~every 45 minutes).";
  }
  if (plan.minutesUntilNext == null) {
    return "Checking reviews on a schedule when Google is connected.";
  }
  if (plan.minutesUntilNext === 0) {
    return "Next review check is due — it will run on the next scheduler tick.";
  }
  return `Next review check in ~${plan.minutesUntilNext}m (about every 45 minutes when due).`;
}
