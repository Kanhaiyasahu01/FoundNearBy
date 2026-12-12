import "server-only";

import { prisma } from "@/lib/prisma";
import { queueGbpCheck } from "@/server/actions/gbp-schedule";
import { loadGbpTarget, readRemoteContact, resolveGbp } from "@/server/actions/gbp-target";
import { serializeCategoryValue } from "@/server/actions/payload";
import { saveSuggestions, suggestionIdempotencyKey } from "@/server/actions/store";
import { GbpError } from "@/server/channels/gbp/errors";
import { planCategoryRestore, planServiceRestore } from "@/server/guard/restore-rules";
import { parseCategoriesData, parseServicesData } from "@/server/guard/snapshot";

export type RestoreCategoriesResult =
  | { ok: true; actionId: string }
  | { ok: false; error: string };

/**
 * "Put my categories back": turn ONE outside categories change into an
 * awaiting-approval action that undoes it against what Google shows now (ADR 0028,
 * ADR 0025). Nothing is sent here: the owner reviews and approves the action, and
 * it always waits for them (ADR 0027). Scoped to the business (taken from the
 * session by the caller): another business's change id is simply not found. A
 * waiting categories change made from the categories card is replaced by this one
 * (one proposal per business and field).
 */
export async function restoreCategoriesChange(
  businessId: string,
  changeId: string
): Promise<RestoreCategoriesResult> {
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, businessId, source: "OUTSIDE", field: "categories" },
    select: { id: true, beforeData: true, afterData: true },
  });
  const before = parseCategoriesData(change?.beforeData);
  const after = parseCategoriesData(change?.afterData);
  if (!change || !before || !after) {
    return { ok: false, error: "That change cannot be put back automatically. Change it on Google." };
  }

  const target = await loadGbpTarget(businessId);
  if (!target) return { ok: false, error: "Connect your Google profile first." };
  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready) {
    return { ok: false, error: "This Google connection cannot update categories." };
  }

  let remote;
  try {
    remote = await readRemoteContact(ready, target.organizationId);
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    return { ok: false, error: "Could not reach Google right now. Try again in a moment." };
  }
  if (!remote) return { ok: false, error: "That Google profile is no longer on your Google account." };

  const plan = planCategoryRestore(before, after, remote.categories);
  if (!plan.ok) return plan;

  const parts = [
    plan.putBack.length > 0 ? `Put back: ${plan.putBack.join(", ")}` : null,
    plan.remove.length > 0 ? `Take off again: ${plan.remove.join(", ")}` : null,
  ].filter(Boolean);
  const suggestion = {
    field: "categories" as const,
    value: serializeCategoryValue(plan.value),
    current: serializeCategoryValue(plan.current),
    title: "Put your categories back",
    detail: `${parts.join(". ")}. Your main category stays the same.`,
    severity: "LOW" as const,
  };
  await saveSuggestions({
    businessId,
    externalRef: target.externalRef,
    // Detection never owns categories, so nothing else is closed out here.
    checkedFields: [],
    suggestions: [suggestion],
  });

  const action = await prisma.action.findUnique({
    where: {
      idempotencyKey: suggestionIdempotencyKey(businessId, target.externalRef, suggestion),
    },
    select: { id: true, businessId: true },
  });
  if (!action || action.businessId !== businessId) {
    return { ok: false, error: "Could not save that change. Try again." };
  }
  // The owner has acted on it: it no longer counts as waiting on Home.
  await prisma.listingChange.updateMany({
    where: { id: change.id, businessId, status: "OPEN" },
    data: { status: "ACKNOWLEDGED" },
  });
  return { ok: true, actionId: action.id };
}

export type AddBackServicesResult =
  | { ok: true; added: number; alreadyInProfile: number; skipped: number }
  | { ok: false; error: string };

/**
 * "Add back to my profile": copy the services an outside change removed from
 * Google into the owner's own profile. FoundNearBy cannot remove or restore
 * services on Google by itself (ADR 0026: add-only, owned by detection), so the
 * next profile check proposes adding them to Google and the owner approves that.
 * Names already in the profile (any case) are skipped; names or counts the profile
 * form would refuse are left out. Scoped to the business.
 */
export async function addBackServices(
  businessId: string,
  changeId: string
): Promise<AddBackServicesResult> {
  const change = await prisma.listingChange.findFirst({
    where: { id: changeId, businessId, source: "OUTSIDE", field: "services" },
    select: { id: true, beforeData: true, afterData: true },
  });
  const before = parseServicesData(change?.beforeData);
  const after = parseServicesData(change?.afterData);
  if (!change || !before || !after) {
    return { ok: false, error: "That change cannot be added back automatically. Add the services in your profile." };
  }

  const existing = await prisma.service.findMany({
    where: { businessId },
    orderBy: { sortOrder: "asc" },
    take: 100,
    select: { name: true, sortOrder: true },
  });
  const plan = planServiceRestore(before, after, existing.map((s) => s.name));
  if (!plan.ok) return plan;

  const last = existing.reduce((max, s) => Math.max(max, s.sortOrder), -1);
  if (plan.add.length > 0) {
    await prisma.service.createMany({
      data: plan.add.map((name, index) => ({ businessId, name, sortOrder: last + 1 + index })),
      skipDuplicates: true,
    });
  }
  await prisma.listingChange.updateMany({
    where: { id: change.id, businessId, status: "OPEN" },
    data: { status: "ACKNOWLEDGED" },
  });

  // Best effort: let detection propose the Google add now.
  try {
    await queueGbpCheck(businessId);
  } catch (error) {
    console.error("add back services: could not queue a profile check", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }
  return {
    ok: true,
    added: plan.add.length,
    alreadyInProfile: plan.alreadyInProfile,
    skipped: plan.skipped,
  };
}
