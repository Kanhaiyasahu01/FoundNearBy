import "server-only";

import { prisma } from "@/lib/prisma";
import {
  parseProfileImprovements,
  type ProfileImprovementsConfig,
} from "@/server/improvements/settings-model";

/** The business's profile-improvement settings. One indexed read. */
export async function loadProfileImprovements(businessId: string): Promise<ProfileImprovementsConfig> {
  const row = await prisma.business.findUnique({
    where: { id: businessId },
    select: { profileImprovements: true },
  });
  return parseProfileImprovements(row?.profileImprovements);
}

/** When improvements were last prepared and how many, for the Automation card; null before the first run. */
export async function loadLastImprovementRun(businessId: string): Promise<{ at: Date; summary: string | null } | null> {
  const run = await prisma.agentRun.findFirst({
    where: { businessId, kind: "weekly.improvements", status: "SUCCEEDED" },
    orderBy: { startedAt: "desc" },
    select: { startedAt: true, summary: true },
  });
  return run ? { at: run.startedAt, summary: run.summary } : null;
}

/** Persist a full config (the caller has authorised and validated it). */
export async function saveProfileImprovements(businessId: string, config: ProfileImprovementsConfig): Promise<void> {
  await prisma.business.update({
    where: { id: businessId },
    data: { profileImprovements: parseProfileImprovements(config) },
  });
}
