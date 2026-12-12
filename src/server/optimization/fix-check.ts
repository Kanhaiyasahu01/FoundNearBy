import "server-only";

import { prisma } from "@/lib/prisma";
import { GBP_DETECT_JOB } from "@/server/actions/gbp-jobs";
import { GOOGLE_UPDATE_DELAY_MS } from "@/server/channels/gbp/timing";
import { enqueueJob } from "@/server/jobs/store";
import { canMarkDone } from "@/server/optimization/fix-check-model";
import { buildHomeScoreModel } from "@/server/optimization/home-model";
import { loadStoredScan } from "@/server/optimization/scan";

export type RequestFixCheckResult = { ok: true; checkAt: Date } | { ok: false; error: string };

/**
 * The owner says they fixed `ruleId` on Google. Remember it, and schedule a re-check for when Google can show the
 * change (about 10 minutes), never right away: Google would still answer with the old profile. The id is checked
 * against the stored scan, so only a fix that is really open (and made on Google) is accepted. The business comes
 * from the session, never the form.
 */
export async function requestFixCheck(input: { businessId: string; ruleId: string; now?: Date }): Promise<RequestFixCheckResult> {
  const now = input.now ?? new Date();
  const scan = await loadStoredScan(input.businessId);
  const task = buildHomeScoreModel(scan, now).tasks.find((candidate) => candidate.id === input.ruleId);
  if (!task || !canMarkDone(task)) return { ok: false, error: "That fix cannot be re-checked this way." };

  const checkAt = new Date(now.getTime() + GOOGLE_UPDATE_DELAY_MS);
  await prisma.fixCheck.upsert({
    where: { businessId_ruleId: { businessId: input.businessId, ruleId: input.ruleId } },
    create: { businessId: input.businessId, ruleId: input.ruleId, requestedAt: now, checkAt },
    update: { requestedAt: now, checkAt },
  });
  // The normal check job, scheduled for `checkAt`. One key per business and minute, so taps on several fixes in
  // the same minute share one re-check (it re-reads the whole profile anyway).
  await enqueueJob({
    type: GBP_DETECT_JOB,
    payload: { businessId: input.businessId },
    idempotencyKey: `${GBP_DETECT_JOB}:recheck:${input.businessId}:${Math.floor(checkAt.getTime() / 60_000)}`,
    runAt: checkAt,
    maxAttempts: 3,
  });
  return { ok: true, checkAt };
}
