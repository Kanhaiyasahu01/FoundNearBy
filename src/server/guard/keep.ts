import "server-only";

import { prisma } from "@/lib/prisma";
import { queueGbpCheck } from "@/server/actions/gbp-schedule";
import { isGuardField } from "@/server/guard/changes";
import { keepValueFor } from "@/server/guard/keep-rules";

export type KeepResult = { ok: true } | { ok: false; error: string };

/**
 * "Keep this change": the owner is happy with an edit that was made on Google,
 * so copy Google's new value into the owner's own profile. After that the profile
 * and Google agree, and the next profile check stops suggesting that the value be
 * put back. Nothing is sent to Google. Only phone, website and description can be
 * kept (`keepValueFor` validates and normalises like the profile form).
 *
 * Scoped to the business (taken from the session by the caller): another
 * business's change id is simply not found. Only an OPEN change made outside
 * FoundNearBy can be kept. The change is marked seen, and a profile check is queued
 * so any waiting "make Google match" suggestion for this field is closed.
 */
export async function keepListingChange(
  businessId: string,
  changeId: string
): Promise<KeepResult> {
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, businessId, source: "OUTSIDE", status: "OPEN" },
    select: { field: true, after: true },
  });
  if (!change || !isGuardField(change.field)) {
    return { ok: false, error: "That change is no longer waiting." };
  }

  const kept = keepValueFor(change.field, change.after);
  if (!kept.ok) return kept;

  await prisma.$transaction(async (tx) => {
    if (kept.field === "phone") {
      await tx.location.updateMany({
        where: { businessId, isPrimary: true },
        data: { phone: kept.value },
      });
    } else if (kept.field === "website") {
      await tx.business.update({
        where: { id: businessId },
        data: { website: kept.value },
      });
    } else {
      await tx.business.update({
        where: { id: businessId },
        data: { description: kept.value },
      });
    }
    await tx.listingChange.updateMany({
      where: { id: changeId, businessId, status: "OPEN" },
      data: { status: "ACKNOWLEDGED" },
    });
  });

  // Best effort: close any waiting suggestion to put the old value back.
  try {
    await queueGbpCheck(businessId);
  } catch (error) {
    console.error("keep change: could not queue a profile check", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }
  return { ok: true };
}
