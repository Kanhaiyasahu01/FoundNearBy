import "server-only";

import { prisma } from "@/lib/prisma";
import { localPostPayloadSchema } from "@/server/posts/payload";
import {
  describeDraftProgress,
  type DraftProgress,
} from "@/server/posts/draft-status-model";
import { GBP_POST_DRAFT_JOB } from "@/server/posts/draft-job";

/**
 * Progress of one AI drafting request. Both reads are keyed by the session's
 * `businessId` (it is part of the job's idempotency key and of every draft's
 * key), so a batch id from another tenant matches nothing. One indexed read
 * while in flight, plus one COUNT once the job has succeeded.
 */
export async function loadPostDraftProgress(
  businessId: string,
  batch: string
): Promise<DraftProgress> {
  const job = await prisma.job.findUnique({
    where: { idempotencyKey: `${GBP_POST_DRAFT_JOB}:${businessId}:${batch}` },
    select: { status: true, attempts: true, maxAttempts: true, createdAt: true },
  });
  // The draft count only matters once the job claims to be finished, so the
  // streamed (repeated) read stays a single query until then.
  const draftsCreated =
    job?.status === "SUCCEEDED"
      ? await prisma.action.count({
          where: {
            businessId,
            type: "GBP_LOCAL_POST",
            idempotencyKey: {
              startsWith: `gbp.local_post:${businessId}:${batch}:`,
            },
          },
        })
      : 0;
  return describeDraftProgress(job, draftsCreated);
}

/**
 * Texts the Post Agent saved for one request, oldest first. Tenant-scoped by
 * `businessId` and bounded (a series is at most 8). Payloads that no longer
 * parse are skipped rather than shown half-broken.
 */
export async function loadDraftedPostTexts(
  businessId: string,
  batch: string
): Promise<string[]> {
  const rows = await prisma.action.findMany({
    where: {
      businessId,
      type: "GBP_LOCAL_POST",
      idempotencyKey: { startsWith: `gbp.local_post:${businessId}:${batch}:` },
    },
    orderBy: { createdAt: "asc" },
    take: 8,
    select: { payload: true },
  });
  return rows.flatMap((row) => {
    const parsed = localPostPayloadSchema.safeParse(row.payload);
    return parsed.success ? [parsed.data.summary] : [];
  });
}
