import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/** How long finished jobs stay for debugging. Approval history lives on `Action`, not here. */
export const SUCCEEDED_RETENTION_DAYS = 30;
const BATCH = 500;

/**
 * Delete finished (SUCCEEDED) jobs older than the retention window, in a bounded
 * batch so one call never holds a long lock. FAILED jobs are kept for
 * investigation; QUEUED and RUNNING are never touched. Returns how many rows
 * were removed, so the caller can run again while it hits the batch size.
 */
export async function pruneFinishedJobs(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - SUCCEEDED_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  return prisma.$executeRaw(Prisma.sql`
    DELETE FROM "Job"
    WHERE "id" IN (
      SELECT "id" FROM "Job"
      WHERE "status" = 'SUCCEEDED' AND "runAt" < ${cutoff}
      LIMIT ${BATCH}
    )
  `);
}
