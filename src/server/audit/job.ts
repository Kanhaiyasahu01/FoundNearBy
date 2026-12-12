import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { completeVisibilityAudit, createRunningAudit } from "@/server/audit/run";
import { loadBusinessSnapshot, type BusinessSnapshot } from "@/server/business/access";
import { enqueueJob } from "@/server/jobs/store";
import { PermanentJobError } from "@/server/jobs/types";

/** Job type for a visibility audit run (registered in `jobs/handlers.ts`). */
export const AUDIT_RUN_JOB = "audit.run";

/** An audit still RUNNING after this long is treated as dead, so a new one may start. */
const STALE_AUDIT_MS = 10 * 60 * 1000;

const payloadSchema = z.object({
  auditId: z.string().min(1),
  businessId: z.string().min(1),
});

/**
 * Queue a visibility audit and return its id. The RUNNING row exists
 * immediately so the UI can show progress, while the (network-touching) scoring
 * runs in a job off the request path. A double click returns the audit already
 * in flight instead of starting a second one.
 */
export async function queueVisibilityAudit(
  business: BusinessSnapshot
): Promise<string> {
  const inFlight = await prisma.visibilityAudit.findFirst({
    where: {
      businessId: business.id,
      status: "RUNNING",
      createdAt: { gt: new Date(Date.now() - STALE_AUDIT_MS) },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (inFlight) return inFlight.id;

  const auditId = await createRunningAudit(business);
  await enqueueJob({
    type: AUDIT_RUN_JOB,
    payload: { auditId, businessId: business.id },
    idempotencyKey: `${AUDIT_RUN_JOB}:${auditId}`,
    // The audit marks itself FAILED; retrying would only re-run a settled row.
    maxAttempts: 1,
  });
  return auditId;
}

/**
 * `audit.run`: complete a queued audit. A row that is no longer RUNNING was
 * already handled (duplicate delivery), so it is skipped. A scoring failure
 * leaves the audit FAILED with a message the owner can see.
 */
export async function runVisibilityAuditJob(payload: unknown): Promise<void> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");
  const { auditId, businessId } = parsed.data;

  const audit = await prisma.visibilityAudit.findFirst({
    where: { id: auditId, businessId, status: "RUNNING" },
    select: { id: true },
  });
  if (!audit) return;

  const business = await loadBusinessSnapshot(businessId);
  if (!business) {
    await prisma.visibilityAudit.update({
      where: { id: auditId },
      data: { status: "FAILED", summary: "The business no longer exists", completedAt: new Date() },
    });
    return;
  }

  try {
    await completeVisibilityAudit(auditId, business);
  } catch (error) {
    // `completeVisibilityAudit` already marked the row FAILED.
    console.error("audit.run failed", { error: error instanceof Error ? error.name : "UnknownError" });
  }
}
