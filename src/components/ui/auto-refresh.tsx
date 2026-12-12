"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

type AutoRefreshProps = {
  /** Poll only while background work is pending; render nothing otherwise. */
  active: boolean;
  intervalMs?: number;
  /** Stop after this many refreshes so a stuck job can never poll forever. */
  maxTicks?: number;
};

/**
 * Re-fetches the server-rendered page every few seconds while something is
 * happening in the background (a queued audit, an action being sent). It is a
 * leaf with no markup: the page itself stays a Server Component, and the
 * interval is cleared the moment the work settles or the user leaves.
 */
export function AutoRefresh({
  active,
  intervalMs = 3000,
  maxTicks = 20,
}: AutoRefreshProps) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      router.refresh();
      if (ticks >= maxTicks) clearInterval(timer);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs, maxTicks, router]);

  return null;
}
