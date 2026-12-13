import "server-only";

import { cookies } from "next/headers";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import { googleAccess } from "@/server/channels/gbp/google-access";
import {
  buildAutomationSwitches,
  shouldShowFirstRun,
  type AutomationSwitch,
} from "@/server/improvements/first-run-model";
import { loadProfileImprovements } from "@/server/improvements/settings-store";
import { isLlmConfigured } from "@/server/llm/config";
import { prisma } from "@/lib/prisma";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { sendsWithoutTap } from "@/server/reputation/reply-rules";
import { loadReviewReplyRules } from "@/server/reputation/reply-rules-store";
import { parseWebsiteSuggestions } from "@/server/website/settings-model";

/** Remembers, in this browser, which business had its automation card closed. */
export const AUTOMATION_CARD_COOKIE = "fnb-automation-card";

/** The switches for Home's automation card, or null when the card should not show. */
export async function loadFirstRun(businessId: string): Promise<AutomationSwitch[] | null> {
  const [jar, access] = await Promise.all([cookies(), googleAccess(businessId)]);
  const dismissed = jar.get(AUTOMATION_CARD_COOKIE)?.value === businessId;
  if (!shouldShowFirstRun({ dismissed, googleAllowed: access.allowed, aiOn: isLlmConfigured() })) return null;

  const [rules, posts, improvements, business] = await Promise.all([
    loadReviewReplyRules(businessId),
    loadPostAutopilot(businessId),
    loadProfileImprovements(businessId),
    prisma.business.findUnique({ where: { id: businessId }, select: { websiteSuggestions: true, promoSuggestions: true } }),
  ]);
  return buildAutomationSwitches({
    repliesOn: sendsWithoutTap(rules.stars[4], 4) && sendsWithoutTap(rules.stars[5], 5),
    postsOn: getGbpProvider()?.capabilities().posts === "supported" ? posts.config.enabled : null,
    improvementsOn: improvements.enabled,
    websiteOn: parseWebsiteSuggestions(business?.websiteSuggestions).enabled,
    promosOn: business?.promoSuggestions ?? false,
  });
}
