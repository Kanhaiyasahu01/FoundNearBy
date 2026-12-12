import "server-only";

import { prisma } from "@/lib/prisma";
import {
  MEDIA_CATEGORY_LABEL,
  approvedMediaCreateSchema,
  mediaCreatePayloadSchema,
} from "@/server/media/payload";

export type ScheduledPhoto = {
  actionId: string;
  /** Waiting for the owner's OK, or approved and waiting for its time. */
  state: "waiting" | "scheduled";
  url: string;
  categoryLabel: string;
  scheduledFor: string | null;
  batchId: string | null;
};

/**
 * The owner's photos that have not gone to Google yet: waiting for approval, or approved and waiting
 * for their time. Bounded, tenant-scoped, oldest first. A row whose JSON no longer parses is left out.
 */
export async function listScheduledPhotos(businessId: string): Promise<ScheduledPhoto[]> {
  const rows = await prisma.action.findMany({
    where: { businessId, type: "GBP_MEDIA_CREATE", status: { in: ["AWAITING_APPROVAL", "APPROVED"] } },
    orderBy: { createdAt: "asc" },
    take: 40,
    select: { id: true, status: true, payload: true, approvedPayload: true },
  });
  const photos: ScheduledPhoto[] = [];
  for (const row of rows) {
    const approved = approvedMediaCreateSchema.safeParse(row.approvedPayload);
    const proposal = mediaCreatePayloadSchema.safeParse(row.payload);
    const data = approved.success ? approved.data : proposal.success ? proposal.data : null;
    if (!data) continue;
    photos.push({
      actionId: row.id,
      state: row.status === "AWAITING_APPROVAL" ? "waiting" : "scheduled",
      url: data.sourceUrl,
      categoryLabel: MEDIA_CATEGORY_LABEL[data.category ?? "ADDITIONAL"],
      scheduledFor: data.scheduledFor ?? null,
      batchId: data.batchId ?? null,
    });
  }
  return photos;
}
