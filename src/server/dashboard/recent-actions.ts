import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { cookies } from "next/headers";
import {
  countUnseenActions,
  RECENT_ACTIONS_WINDOW_MS,
  toRecentActionItem,
  type RecentActionsFeed,
} from "@/server/dashboard/recent-actions-model";

export type {
  RecentActionItem,
  RecentActionsFeed,
} from "@/server/dashboard/recent-actions-model";
export {
  ACTION_TYPE_LABEL,
  RECENT_ACTIONS_WINDOW_MS,
  countUnseenActions,
  formatActionWhen,
} from "@/server/dashboard/recent-actions-model";

/** Cookie set when the owner opens `/activity` — clears the top-bar badge. */
export const ACTIVITY_SEEN_COOKIE = "lp_activity_seen_at";

/** Max rows fetched once, then split into last-24h vs earlier. */
const FETCH_LIMIT = 40;
/** Cap shown in the earlier bucket so the Activity page stays scannable. */
const EARLIER_LIMIT = 8;

/**
 * One bounded query of newest actions, split into last-24h and earlier.
 * Wrapped in `React.cache` so the shell bell and `/activity` share one DB
 * round-trip per request. `unseenCount` uses the Activity-seen cookie.
 */
export const loadRecentActionsFeed = cache(
  async (
    businessId: string,
    now = new Date()
  ): Promise<RecentActionsFeed> => {
    const cutoff = new Date(now.getTime() - RECENT_ACTIONS_WINDOW_MS);
    const [rows, jar] = await Promise.all([
      prisma.action.findMany({
        where: { businessId },
        orderBy: { createdAt: "desc" },
        take: FETCH_LIMIT,
        select: {
          id: true,
          type: true,
          status: true,
          createdAt: true,
          recommendation: { select: { title: true } },
        },
      }),
      cookies(),
    ]);

    const items = rows.map((row) => toRecentActionItem(row, cutoff));
    const last24h = items.filter((item) => item.isLast24h);
    const earlier = items
      .filter((item) => !item.isLast24h)
      .slice(0, EARLIER_LIMIT);

    const needsAttentionCount = last24h.filter(
      (item) =>
        item.status === "AWAITING_APPROVAL" || item.status === "FAILED"
    ).length;

    const feedBase = { last24h, earlier };
    const unseenCount = countUnseenActions(
      feedBase,
      jar.get(ACTIVITY_SEEN_COOKIE)?.value
    );

    return {
      last24h,
      earlier,
      needsAttentionCount,
      last24hCount: last24h.length,
      unseenCount,
    };
  }
);
