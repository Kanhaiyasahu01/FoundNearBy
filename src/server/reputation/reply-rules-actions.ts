"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import {
  buildStoredRules,
  REPLY_MODES,
  STARS,
  type StarRule,
} from "@/server/reputation/reply-rules";
import { listReplyTemplates } from "@/server/reputation/templates";
import { cleanBrandVoice, isEmptyVoice } from "@/server/reputation/voice";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;
const BACK = "/automation";

const modeSchema = z.enum(REPLY_MODES);

/**
 * Owner saves the brand voice for every review reply: a tone line, a sign-off and a few words to use.
 * Stored in its own column, so saving it never touches the per-star rules (and the other way round).
 * The business comes from the session; every field is cleaned to one short line. Empty fields clear it.
 */
export async function saveBrandVoiceAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  const voice = cleanBrandVoice({
    tone: formData.get("voice_tone"),
    signOff: formData.get("voice_signoff"),
    words: formData.get("voice_words"),
  });
  await prisma.business.update({
    where: { id: workspace.business.id },
    data: { brandVoice: isEmptyVoice(voice) ? Prisma.DbNull : voice },
  });
  redirect(`${BACK}?saved=1`);
}

/**
 * Owner saves the five per-star review reply rules (ADR 0029). Everything is
 * checked here, never trusted from the form:
 * - the business comes from the session;
 * - a mode must be one of the four; anything else becomes "AI with approval";
 * - a template must be one of THIS business's own templates;
 * - `buildStoredRules` then forces the limits (1-3 star replies never send alone
 *   and are never ignored), so a forged form cannot get past them.
 * Saving stamps the time, so the new rules only apply to replies created after it.
 */
export async function saveReviewReplyRulesAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");
  const businessId = workspace.business.id;

  const ownTemplateIds = new Set(
    (await listReplyTemplates(businessId)).map((template) => template.id)
  );

  const input: Partial<Record<(typeof STARS)[number], Partial<StarRule>>> = {};
  for (const star of STARS) {
    const mode = modeSchema.safeParse(formData.get(`mode_${star}`));
    const rawTemplate = formData.get(`template_${star}`);
    const templateId =
      typeof rawTemplate === "string" && ownTemplateIds.has(rawTemplate)
        ? rawTemplate
        : null;
    const tone = formData.get(`tone_${star}`);
    input[star] = {
      mode: mode.success ? mode.data : "AI_APPROVAL",
      templateId,
      tone: typeof tone === "string" ? tone : null,
    };
  }

  await prisma.business.update({
    where: { id: businessId },
    data: { reviewReplyRules: buildStoredRules(input, new Date()) },
  });
  redirect(`${BACK}?saved=1`);
}
