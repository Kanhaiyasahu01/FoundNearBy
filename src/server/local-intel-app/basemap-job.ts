import "server-only";

import { z } from "zod";
import { enqueueJob } from "@/server/jobs/store";
import { PermanentJobError } from "@/server/jobs/types";
import { basemapKey } from "@/server/local-intel";
import { drawBasemap, viewOfArea, type MapArea } from "@/server/local-intel-app/basemap";
import { getLocalIntelRuntime } from "@/server/local-intel-app/runtime";

/** Draws one base map picture and stores it. */
export const LOCAL_INTEL_BASEMAP_JOB = "local-intel.basemap";

const payloadSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  gridSize: z.number().int().min(3).max(25),
  radiusM: z.number().int().min(100).max(100_000),
});

/** A few tries cover a map source that is briefly unreachable. */
const MAX_ATTEMPTS = 3;
const HOUR_MS = 60 * 60 * 1000;

/**
 * Queues the drawing of one picture. The key is the picture's own name plus the hour, so a page that is opened many times queues it
 * once, and a picture that failed is tried again within the hour after, never blocked forever.
 */
export async function enqueueBasemap(area: MapArea, now: Date = new Date()): Promise<void> {
  const provider = getLocalIntelRuntime()?.basemap ?? null;
  if (provider === null) return;
  const key = basemapKey(viewOfArea(area), provider.styleVersion);
  try {
    await enqueueJob({
      type: LOCAL_INTEL_BASEMAP_JOB,
      payload: { lat: area.lat, lng: area.lng, gridSize: area.gridSize, radiusM: area.radiusM },
      idempotencyKey: `li-basemap:${key}:${Math.floor(now.getTime() / HOUR_MS)}`,
      maxAttempts: MAX_ATTEMPTS,
    });
  } catch (error) {
    // Two pages opened at the same instant can both queue the same picture; the second finds it already queued, which is the goal.
    if ((error as { code?: string } | null)?.code !== "P2002") throw error;
  }
}

/** The job handler. Safe to run twice: the picture is stored once under its key. Retries when the map data cannot be reached. */
export async function handleLocalIntelBasemap(payload: unknown): Promise<void> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) throw new PermanentJobError("Invalid local-intel basemap payload");
  await drawBasemap(parsed.data);
}
