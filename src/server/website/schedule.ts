import "server-only";

import { prisma } from "@/lib/prisma";
import { enqueueJob } from "@/server/jobs/store";
import { kickJobs } from "@/server/jobs/kick";
import { WEBSITE_PROPOSE_JOB } from "@/server/website/jobs";
import { parseWebsiteSuggestions } from "@/server/website/settings-model";

/**
 * Queue one look at "should we suggest a website?" for a business, once per UTC day (the Pilot cadence). Does
 * nothing when the owner turned website suggestions off. The job itself applies the full rule, so this only
 * saves a job row for a business that can never get a suggestion.
 */
export async function queueWebsiteProposal(businessId: string): Promise<void> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { websiteSuggestions: true },
  });
  if (!business || !parseWebsiteSuggestions(business.websiteSuggestions).enabled) return;

  const day = new Date().toISOString().slice(0, 10);
  await enqueueJob({
    type: WEBSITE_PROPOSE_JOB,
    payload: { businessId },
    idempotencyKey: `${WEBSITE_PROPOSE_JOB}:${businessId}:${day}`,
    maxAttempts: 3,
  });
  kickJobs();
}
