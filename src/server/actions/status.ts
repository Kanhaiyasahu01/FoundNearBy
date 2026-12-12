import type { ActionStatus } from "@/generated/prisma/enums";

/**
 * The only legal moves of an action. Kept as data so the server, the runner and
 * the UI agree, and so an illegal jump (for example straight to VERIFIED, or
 * running something the owner never approved) fails loudly.
 *
 * SUBMITTED means the channel accepted it; VERIFIED needs a read-back.
 */
const TRANSITIONS: Record<ActionStatus, readonly ActionStatus[]> = {
  AWAITING_APPROVAL: ["APPROVED", "DISMISSED"],
  APPROVED: ["RUNNING", "DISMISSED"],
  // RUNNING -> APPROVED is a transient failure that will be retried (or a wait
  // for an earlier change to the same field). RUNNING -> DISMISSED is a change
  // replaced by a newer approved one before anything was sent (write-order.ts).
  RUNNING: ["SUBMITTED", "APPROVED", "FAILED", "DISMISSED"],
  // SUBMITTED -> APPROVED: owner edits a sent reply/profile value and re-queues.
  SUBMITTED: ["VERIFIED", "FAILED", "APPROVED", "DISMISSED"],
  // The owner may retry a failed action (after reconnecting, say) or drop it.
  FAILED: ["APPROVED", "DISMISSED"],
  // VERIFIED -> APPROVED: owner revises a confirmed change; -> DISMISSED after delete reply.
  VERIFIED: ["APPROVED", "DISMISSED"],
  DISMISSED: [],
};

/** True when `from -> to` is allowed. */
export function canTransition(from: ActionStatus, to: ActionStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Throw on an illegal move; a programming error, never user input. */
export function assertTransition(from: ActionStatus, to: ActionStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Illegal action transition ${from} -> ${to}`);
  }
}

/** Statuses the owner can still change their mind about (edit, approve, dismiss). */
export function isOwnerDecidable(status: ActionStatus): boolean {
  return status === "AWAITING_APPROVAL";
}

/** Statuses that need no further work and read as history. */
export function isSettled(status: ActionStatus): boolean {
  return status === "VERIFIED" || status === "DISMISSED";
}

/**
 * Owner-facing wording per status. Honest by construction: nothing says
 * "published" before a read-back found the change.
 */
export const ACTION_STATUS_LABEL: Record<ActionStatus, string> = {
  AWAITING_APPROVAL: "Needs your approval",
  APPROVED: "Approved, waiting to run",
  RUNNING: "Sending…",
  SUBMITTED: "Sent, confirming",
  VERIFIED: "Confirmed",
  FAILED: "Failed",
  DISMISSED: "Dismissed",
};
