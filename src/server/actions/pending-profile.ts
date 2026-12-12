import "server-only";

import { prisma } from "@/lib/prisma";
import { gbpActionPayloadSchema, type GbpField } from "@/server/actions/payload";

/** One profile change waiting for the owner's tap (never the Prisma row). */
export type PendingProfileChange = {
  id: string;
  field: GbpField;
  /** What would be sent (the owner's saved value, or the proposal). */
  value: string;
  /** What Google showed when it was proposed; null when empty. */
  current: string | null;
};

/** Most changes shown at once: a profile has six fields, so this is generous and bounded. */
const PENDING_LIMIT = 10;

/**
 * Profile changes (description, website, phone, hours, categories, services)
 * that are waiting for this business's owner to approve, newest first. One
 * indexed read scoped to the business, which the caller took from the session.
 * Rows that no longer parse are skipped rather than shown half-read.
 */
export async function listPendingProfileChanges(
  businessId: string
): Promise<PendingProfileChange[]> {
  const rows = await prisma.action.findMany({
    where: {
      businessId,
      type: "GBP_PROFILE_UPDATE",
      status: "AWAITING_APPROVAL",
    },
    orderBy: { createdAt: "desc" },
    take: PENDING_LIMIT,
    select: { id: true, payload: true },
  });
  return rows.flatMap((row) => {
    const payload = gbpActionPayloadSchema.safeParse(row.payload);
    return payload.success
      ? [
          {
            id: row.id,
            field: payload.data.field,
            value: payload.data.value,
            current: payload.data.current,
          },
        ]
      : [];
  });
}
