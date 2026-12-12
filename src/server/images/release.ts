import "server-only";

import { prisma } from "@/lib/prisma";
import { logExpectedFailure } from "@/lib/safe-log";
import { getImageStore } from "@/server/images/factory";

/** A hosted photo nobody used is removed after this long (longest drip: 12 weekly photos = 84 days). */
export const STALE_IMAGE_DAYS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Photos removed per sweep, so one run stays short. */
const SWEEP_BATCH = 50;

/**
 * Remove a hosted photo from the image host (and our record of it) once Google has its own copy, or
 * the owner dropped it, so the host never fills up. Matched by the photo's address and the business,
 * so a link that is not one of our own uploads (a pasted link, a photo already on Google) is simply
 * ignored. A failure is logged and swallowed: the daily sweep removes whatever is left, and a delete
 * must never fail the send that triggered it. Returns whether a photo was removed.
 */
export async function releaseImage(businessId: string, url: string | null | undefined): Promise<boolean> {
  if (!url) return false;
  try {
    const store = getImageStore();
    const asset = await prisma.imageAsset.findFirst({ where: { businessId, url }, select: { id: true, ref: true, store: true } });
    if (!store || !asset || asset.store !== store.id) return false;
    await store.delete(asset.ref);
    await prisma.imageAsset.deleteMany({ where: { id: asset.id } });
    return true;
  } catch (error) {
    logExpectedFailure("image release failed", error);
    return false;
  }
}

/**
 * The daily sweep: remove hosted photos that were uploaded but never used for a long time (an
 * abandoned draft), a few at a time. Safe to repeat. Returns how many were removed.
 */
export async function sweepStaleImages(now = new Date()): Promise<number> {
  const store = getImageStore();
  if (!store) return 0;
  const stale = await prisma.imageAsset.findMany({
    where: { store: store.id, createdAt: { lt: new Date(now.getTime() - STALE_IMAGE_DAYS * DAY_MS) } },
    orderBy: { createdAt: "asc" },
    take: SWEEP_BATCH,
    select: { id: true, ref: true },
  });
  let removed = 0;
  for (const asset of stale) {
    try {
      await store.delete(asset.ref);
      await prisma.imageAsset.deleteMany({ where: { id: asset.id } });
      removed += 1;
    } catch (error) {
      logExpectedFailure("stale image delete failed", error);
    }
  }
  return removed;
}
