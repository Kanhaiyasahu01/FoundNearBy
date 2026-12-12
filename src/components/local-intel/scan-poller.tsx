"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { pokeMapsScanAction } from "@/server/local-intel-app/actions";

/**
 * Rendered only while a scan is running. It asks the server to run any due scan step, then refreshes the page, until the
 * parent stops rendering it. This is what makes results appear on their own in development, where nothing else calls the
 * job runner on a timer. It stores nothing and shows nothing.
 */
export function ScanPoller({ intervalMs }: { intervalMs: number }) {
  const router = useRouter();

  useEffect(() => {
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        await pokeMapsScanAction();
      } catch {
        // A failed poke is harmless: the next tick or the safety-net runner picks the job up.
      }
      if (!stopped) router.refresh();
    }, intervalMs);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [router, intervalMs]);

  return null;
}
