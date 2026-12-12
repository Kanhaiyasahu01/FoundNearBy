import type { ActionStatus } from "@/generated/prisma/enums";

/**
 * True when an action counts toward the Agent activity nav badge: autopilot
 * already sent it (SUBMITTED or VERIFIED) and the owner has not acknowledged.
 * Acknowledge is UX only — it does not change Google state.
 */
export function matchesUnreviewedAgentActivity(row: {
  autoApproved: boolean;
  ownerAcknowledgedAt: Date | null;
  status: ActionStatus;
}): boolean {
  return (
    row.autoApproved &&
    row.ownerAcknowledgedAt === null &&
    (row.status === "SUBMITTED" || row.status === "VERIFIED")
  );
}
