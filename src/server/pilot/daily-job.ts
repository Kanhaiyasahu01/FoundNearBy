import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { queueGbpCheck } from "@/server/actions/gbp-schedule";
import { loadAttentionFeed } from "@/server/attention/feed";
import { PermanentJobError, type JobContext } from "@/server/jobs/types";
import { pruneOldLeads } from "@/server/enquiries/store";
import { logExpectedFailure } from "@/lib/safe-log";
import { sweepStaleImages } from "@/server/images/release";
import { queueMapsRanking } from "@/server/local-intel-app/agent";
import { queuePostAutopilot } from "@/server/posts/autopilot-schedule";
import { queueReviewsSync } from "@/server/reputation/schedule";
import { queueWebsiteProposal } from "@/server/website/schedule";

/** Continuous Pilot: daily detect + attention snapshot for one business. */
export const PILOT_DAILY_JOB = "pilot.daily";

const payloadSchema = z.object({
  businessId: z.string().trim().min(1),
});

/**
 * `pilot.daily`: enqueue a GBP detect, nudge review sync, record an AgentRun
 * summary of what still needs the owner. Never auto-publishes.
 */
export async function handlePilotDaily(
  payload: unknown,
  _ctx: JobContext
): Promise<void> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid pilot.daily payload");
  const { businessId } = parsed.data;

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, name: true },
  });
  if (!business) return;

  await queueGbpCheck(businessId);
  await queueReviewsSync(businessId, { scheduled: true });
  // Top up scheduled posts when the owner turned auto-posting on (no-op if off).
  await queuePostAutopilot(businessId, "daily");
  // Offer "Build your website" once, a few days after onboarding, when the business has none (no-op if off).
  await queueWebsiteProposal(businessId).catch((error: unknown) => logExpectedFailure("website proposal not queued", error));
  // Maps ranking: the agent sets the business up from Google and starts this month's scans when they are due. Does nothing
  // unless monthly scans are on in production, and never breaks the daily run.
  await queueMapsRanking(businessId).catch((error: unknown) => logExpectedFailure("maps ranking not queued", error));
  // Retention: drop enquiry leads older than a year (no PII kept forever).
  await pruneOldLeads(businessId);
  // Retention: hosted photos nobody used for a long time are removed from the image host.
  await sweepStaleImages().catch((error: unknown) => logExpectedFailure("image sweep failed", error));

  const attention = await loadAttentionFeed(businessId, 8);
  const summaryParts: string[] = [];
  if (attention.verifyListingCount > 0) {
    summaryParts.push("verify Google profile");
  }
  if (attention.failedCount > 0) {
    summaryParts.push(`${attention.failedCount} failed`);
  }
  if (attention.awaitingCount > 0) {
    summaryParts.push(`${attention.awaitingCount} awaiting approval`);
  }
  if (attention.items.some((i) => i.kind === "low_star_review")) {
    summaryParts.push("low-star replies need you");
  }
  if (attention.newEnquiryCount > 0) {
    summaryParts.push(
      `${attention.newEnquiryCount} new enquir${attention.newEnquiryCount === 1 ? "y" : "ies"}`
    );
  }
  const summary =
    summaryParts.length > 0
      ? `Needs you: ${summaryParts.join("; ")}.`
      : "Nothing waiting — profile check and review sync queued.";

  await prisma.$transaction(async (tx) => {
    await tx.agentRun.create({
      data: {
        businessId,
        kind: "pilot.daily",
        status: "SUCCEEDED",
        // Cost/audit only — never authority to publish.
        summary: summary.slice(0, 500),
        completedAt: new Date(),
      },
    });
    await tx.business.update({
      where: { id: businessId },
      data: { lastPilotDailyAt: new Date() },
    });
  });
}
