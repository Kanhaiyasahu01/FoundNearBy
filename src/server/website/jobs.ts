import "server-only";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { transitionAction } from "@/server/actions/store";
import { PermanentJobError, type JobContext } from "@/server/jobs/types";
import { approvedWebsiteSchema } from "@/server/website/payload";
import { getWebsiteBuilder } from "@/server/website/provider/factory";
import { decideWebsiteProposal } from "@/server/website/proposal-model";
import { loadWebsiteProposalContext } from "@/server/website/proposal-load";
import { proposeWebsite } from "@/server/website/propose";

/** Start the approved website build in the website builder. A long job: only the worker runs it (heavy lane). */
export const WEBSITE_BUILD_APPLY_JOB = "website.build.apply";
/** The agent's daily look: should this business be offered "Build your website" now? */
export const WEBSITE_PROPOSE_JOB = "website.propose";

/** Words shown to the owner while no builder is connected. Never "done", never "building". */
export const WEBSITE_BUILDER_NOT_CONNECTED = "The website builder is not connected yet. Nothing was built.";

const actionSchema = z.object({ actionId: z.string().min(1) });
const businessSchema = z.object({ businessId: z.string().min(1) });

/**
 * `website.build.apply`: run the approved build. Until the external website builder adapter exists (slice B3 of the plan) there is
 * no builder to call, so this fails HONESTLY: the action shows FAILED with a plain reason and the site card shows
 * the same reason; nothing is ever marked building or live. Retry is the same job once a builder is connected.
 */
export async function handleWebsiteBuildApply(payload: unknown, _ctx: JobContext): Promise<void> {
  const parsed = actionSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");
  const { actionId } = parsed.data;

  const claimed = await transitionAction(actionId, "APPROVED", "RUNNING", { incrementAttempts: true, lastError: null });
  if (!claimed) return;

  const action = await prisma.action.findUnique({
    where: { id: actionId },
    select: { type: true, businessId: true, approvedPayload: true },
  });
  if (!action || action.type !== "WEBSITE_GENERATE") {
    await transitionAction(actionId, "RUNNING", "FAILED", { lastError: "This action is not a website build" });
    return;
  }
  if (!approvedWebsiteSchema.safeParse(action.approvedPayload).success) {
    await transitionAction(actionId, "RUNNING", "FAILED", { lastError: "The approved website request was missing or invalid" });
    return;
  }

  const provider = getWebsiteBuilder();
  const reason = provider ? "The website builder connection is not finished yet. Nothing was built." : WEBSITE_BUILDER_NOT_CONNECTED;

  // One site row per business, kept up to date on every try (a test tool run again and again reuses it).
  await prisma.websiteSite.upsert({
    where: { businessId: action.businessId },
    create: { businessId: action.businessId, status: "NOT_STARTED", lastError: reason },
    update: { lastError: reason },
  });
  await transitionAction(actionId, "RUNNING", "FAILED", { lastError: reason });
}

/**
 * `website.propose`: apply the proposal rule to one business and, when it says yes, create the single
 * "Build your website" action. Safe to run twice a day or twice at once: the action key is unique.
 */
export async function handleWebsitePropose(payload: unknown, _ctx: JobContext): Promise<void> {
  const parsed = businessSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid job payload");

  const now = new Date();
  const context = await loadWebsiteProposalContext(parsed.data.businessId);
  if (!context) return;
  const decision = decideWebsiteProposal(context, now);
  if (!decision.propose) return;
  await proposeWebsite(parsed.data.businessId, { source: "agent" });
}
