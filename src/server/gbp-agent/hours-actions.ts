"use server";

import { parseHoursFromWords } from "@/server/gbp-agent/parse-hours";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import type { GbpRegularHours } from "@/server/channels/gbp/types";

export type ReadHoursResult = { ok: true; hours: GbpRegularHours } | { ok: false; error: string };

/**
 * "Write with AI" for opening hours: the owner types their hours in words and gets the weekly grid filled in to
 * check. Nothing is saved or sent here. The business comes from the session; only the text is taken from the caller.
 */
export async function readHoursFromWordsAction(text: string): Promise<ReadHoursResult> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) return { ok: false, error: "Finish setting up your business first." };
  if (typeof text !== "string") return { ok: false, error: "Write your opening hours first." };

  const result = await parseHoursFromWords(business.id, text);
  return result.ok ? { ok: true, hours: result.hours } : { ok: false, error: result.error };
}
