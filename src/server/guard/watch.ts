import "server-only";

import { prisma } from "@/lib/prisma";
import { isGuardField } from "@/server/guard/changes";
import type { GuardField } from "@/server/guard/snapshot";

/** Stored names that are still watched fields; odd or retired values are dropped on read. */
export function ignoredFieldsFrom(stored: readonly string[] | null | undefined): GuardField[] {
  return (stored ?? []).filter(isGuardField);
}

/** The fields this business asked the change guard to stop alerting about. */
export async function loadIgnoredFields(businessId: string): Promise<GuardField[]> {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { guardIgnoredFields: true },
  });
  return ignoredFieldsFrom(business?.guardIgnoredFields);
}

/**
 * Watch or ignore one field (ADR 0028). Ignoring only stops ALERTING: changes are
 * still recorded (as already seen) so the history stays complete, detection keeps
 * proposing to keep the profile in sync, and nothing is sent to Google. Ignoring
 * also marks that field's open changes as seen, so Home stops counting them.
 * Scoped to the business (taken from the session by the caller).
 */
export async function setFieldIgnored(
  businessId: string,
  field: GuardField,
  ignored: boolean
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: businessId },
      select: { guardIgnoredFields: true },
    });
    if (!business) return;
    const current = new Set(ignoredFieldsFrom(business.guardIgnoredFields));
    if (ignored) current.add(field);
    else current.delete(field);
    await tx.business.update({
      where: { id: businessId },
      data: { guardIgnoredFields: [...current] },
    });
    if (ignored) {
      await tx.listingChange.updateMany({
        where: { businessId, field, status: "OPEN" },
        data: { status: "ACKNOWLEDGED" },
      });
    }
  });
}
