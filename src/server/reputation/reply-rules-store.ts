import "server-only";

import { prisma } from "@/lib/prisma";
import { AutomationMode, parseAutomationPolicy } from "@/server/automation/policy";
import {
  parseReviewReplyRules,
  type ReviewReplyRules,
} from "@/server/reputation/reply-rules";
import { parseBrandVoice, type BrandVoice } from "@/server/reputation/voice";

/** The owner's brand voice for review replies; empty (nothing set) when there is none. */
export async function loadBrandVoice(businessId: string): Promise<BrandVoice> {
  const row = await prisma.business.findUnique({
    where: { id: businessId },
    select: { brandVoice: true },
  });
  return parseBrandVoice(row?.brandVoice);
}

/**
 * The effective per-star review reply rules for one business. One read of the
 * business row. With no saved rules they are derived from the old review
 * autopilot switch, so a business that never touches the new settings behaves
 * exactly as before. A missing business gets the safest rules (owner approves).
 */
export async function loadReviewReplyRules(
  businessId: string
): Promise<ReviewReplyRules> {
  const row = await prisma.business.findUnique({
    where: { id: businessId },
    select: { reviewReplyRules: true, automationPolicy: true },
  });
  const legacyAutoOn =
    parseAutomationPolicy(row?.automationPolicy).GBP_REVIEW_REPLY ===
    AutomationMode.AUTO_APPROVE;
  return parseReviewReplyRules(row?.reviewReplyRules, legacyAutoOn);
}
