"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { markActivitySeenAction } from "@/server/dashboard/activity-actions";

/**
 * Runs once when `/activity` mounts so the top-bar badge clears after the
 * owner has seen the list. Refreshes the shell so the bell count updates
 * without a full reload.
 */
export function MarkActivitySeen() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    void markActivitySeenAction()
      .then(() => {
        if (!cancelled) router.refresh();
      })
      .catch(() => {
        // Soft: badge may linger until the next successful visit.
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return null;
}
