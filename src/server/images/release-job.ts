import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import { releaseImage } from "@/server/images/release";
import { enqueueJob } from "@/server/jobs/store";
import { PermanentJobError, type JobContext } from "@/server/jobs/types";

/** Removes one hosted photo from the image host after a safety delay. */
export const IMAGES_RELEASE_JOB = "images.release";

/**
 * How long a hosted photo is kept after Google confirmed the post or photo. Google fetches the link
 * itself, possibly some minutes after the call, and a post's read-back can show OUR link before
 * Google has fetched it, so deleting at the moment of confirmation could leave Google with nothing to
 * fetch. A day is far past any fetch and costs almost no storage.
 */
export const RELEASE_DELAY_MS = 24 * 60 * 60 * 1000;

const payloadSchema = z.object({ businessId: z.string().min(1), url: z.string().url().max(2000) });

/**
 * Queue the removal of a hosted photo for a day from now. Safe to call twice for the same photo (one
 * job per business and link). A link that is not one of our own uploads simply finds nothing when the
 * job runs.
 */
export async function scheduleImageRelease(businessId: string, url: string | null | undefined, now = new Date()): Promise<void> {
  if (!url) return;
  const digest = createHash("sha1").update(url).digest("hex").slice(0, 20);
  await enqueueJob({
    type: IMAGES_RELEASE_JOB,
    payload: { businessId, url },
    idempotencyKey: `${IMAGES_RELEASE_JOB}:${businessId}:${digest}`,
    runAt: new Date(now.getTime() + RELEASE_DELAY_MS),
    maxAttempts: 3,
  });
}

/** `images.release`: delete the hosted photo (a failure is logged and the daily sweep catches it later). */
export async function handleImagesRelease(payload: unknown, _ctx: JobContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid images.release payload");
  await releaseImage(parsed.data.businessId, parsed.data.url);
}
