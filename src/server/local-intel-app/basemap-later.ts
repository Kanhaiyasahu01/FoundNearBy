import "server-only";

import { after } from "next/server";
import { logExpectedFailure } from "@/lib/safe-log";
import type { BasemapLookup } from "@/server/local-intel-app/basemap";
import { enqueueBasemap } from "@/server/local-intel-app/basemap-job";

/**
 * After the page has been sent, queues the pictures it was missing, so the next visit shows them. Used by pages only (it needs
 * Next's `after`), which is why it is not in the job file the background worker loads. A failure here is logged and never reaches
 * the visitor: the page already shows the plain background.
 */
export function queueMissingBasemaps(lookup: Pick<BasemapLookup, "missing">): void {
  if (lookup.missing.length === 0) return;
  const areas = lookup.missing;
  after(async () => {
    for (const area of areas) {
      try {
        await enqueueBasemap(area);
      } catch (error) {
        logExpectedFailure("local-intel basemap enqueue failed", error);
      }
    }
  });
}
