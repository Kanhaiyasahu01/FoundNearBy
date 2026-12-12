import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * A RUNNING action untouched for this long belonged to a dead worker, so it no
 * longer holds up later changes. Matches the queue's lock window (jobs/store.ts).
 */
const STALE_RUNNING_MS = 5 * 60 * 1000;

/** Newer approvals in these states mean the owner's latest intent is not this action. */
const NEWER_INTENT_STATUSES = ["APPROVED", "RUNNING", "SUBMITTED", "VERIFIED", "FAILED"] as const;

/** What an action about to be sent must do about other approved changes to the same field. */
export type WriteOrder = "clear" | "superseded" | "blocked";

/**
 * Decide whether `actionId` (already claimed as RUNNING) may send now.
 *
 * Approved changes to the same field (one recommendation per business and
 * field) must reach Google in approval order, and an older value must never
 * overwrite a newer one. Approval time is the revision:
 *
 * - `superseded`: a later approval exists, so the owner's latest intent is
 *   another action. Do not send this one.
 * - `blocked`: an earlier approval is mid-send. Wait for it, then send ours.
 * - `clear`: nothing conflicts.
 *
 * Running this *after* claiming closes the race: two actions that start together
 * both see each other as RUNNING, and the older one still wins by approval time.
 * Different fields and different businesses never wait on each other.
 */
export async function checkWriteOrder(actionId: string, now = new Date()): Promise<WriteOrder> {
  const self = await prisma.action.findUnique({
    where: { id: actionId },
    select: { recommendationId: true, approvedAt: true },
  });
  if (!self?.approvedAt) return "clear";

  const newer = await prisma.action.findFirst({
    where: {
      recommendationId: self.recommendationId,
      id: { not: actionId },
      approvedAt: { gt: self.approvedAt },
      status: { in: [...NEWER_INTENT_STATUSES] },
    },
    select: { id: true },
  });
  if (newer) return "superseded";

  const earlierInFlight = await prisma.action.findFirst({
    where: {
      recommendationId: self.recommendationId,
      id: { not: actionId },
      approvedAt: { lt: self.approvedAt },
      status: "RUNNING",
      updatedAt: { gt: new Date(now.getTime() - STALE_RUNNING_MS) },
    },
    select: { id: true },
  });
  return earlierInFlight ? "blocked" : "clear";
}
