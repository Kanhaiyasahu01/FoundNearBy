import "server-only";

import { prisma } from "@/lib/prisma";
import { getImageStore } from "@/server/images/factory";
import { ImageStoreError } from "@/server/images/types";
import { inspectImage } from "@/server/images/validate";

/** Uploads one business may make per rolling 24 hours (protects the shared storage quota). */
export const IMAGE_UPLOADS_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How many earlier uploads the composer offers for reuse. */
const RECENT_LIMIT = 6;

/** What the composer needs to show and reuse a photo; never a Prisma model. */
export type PostImageView = {
  id: string;
  url: string;
  width: number;
  height: number;
};

export type UploadResult =
  | { ok: true; image: PostImageView }
  | {
      ok: false;
      status: 400 | 429 | 501 | 502;
      error: string;
    };

/**
 * Whether the server can host uploads at all. The UI offers "Upload" only when
 * true; otherwise owners paste a link.
 */
export function canUploadImages(): boolean {
  return getImageStore() !== null;
}

/**
 * Validate (from the bytes, not the client's claims), rate-limit per business,
 * host through the configured `ImageStore`, and record the asset. Tenant scope
 * is the `businessId` the caller read from the session, never from the request.
 * Two DB round-trips (quota count, insert) plus one store call.
 */
export async function uploadPostImage(
  businessId: string,
  bytes: Uint8Array,
  now = new Date()
): Promise<UploadResult> {
  const store = getImageStore();
  if (!store) {
    return {
      ok: false,
      status: 501,
      error: "Photo upload isn't switched on. Paste a photo link instead.",
    };
  }

  const inspected = inspectImage(bytes);
  if (!inspected.ok) {
    return { ok: false, status: 400, error: inspected.error };
  }

  const used = await prisma.imageAsset.count({
    where: {
      businessId,
      createdAt: { gte: new Date(now.getTime() - DAY_MS) },
    },
  });
  if (used >= IMAGE_UPLOADS_PER_DAY) {
    return {
      ok: false,
      status: 429,
      error: "Daily photo upload limit reached. Try again tomorrow.",
    };
  }

  let stored;
  try {
    stored = await store.upload({
      bytes,
      contentType: inspected.image.contentType,
      folder: `foundnearby/${businessId}`,
    });
  } catch (error) {
    if (error instanceof ImageStoreError) {
      return {
        ok: false,
        status: 502,
        error: "We couldn't save that photo. Try again in a moment.",
      };
    }
    throw error;
  }

  const row = await prisma.imageAsset.create({
    data: {
      businessId,
      store: store.id,
      ref: stored.ref,
      url: stored.url,
      width: stored.width,
      height: stored.height,
      bytes: stored.bytes,
      contentType: inspected.image.contentType,
    },
    select: { id: true, url: true, width: true, height: true },
  });
  return { ok: true, image: row };
}

/**
 * The business's most recent uploads for the composer's "reuse" row. One
 * indexed query (`businessId, createdAt`), bounded.
 */
export async function listRecentPostImages(
  businessId: string
): Promise<PostImageView[]> {
  return prisma.imageAsset.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
    take: RECENT_LIMIT,
    select: { id: true, url: true, width: true, height: true },
  });
}
