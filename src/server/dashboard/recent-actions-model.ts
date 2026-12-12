import type { ActionStatus, ActionType } from "@/generated/prisma/enums";
import { ACTION_STATUS_LABEL } from "@/server/actions/status";

/** How far back “Last 24 hours” reaches. */
export const RECENT_ACTIONS_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Owner-facing action type labels (never raw enum strings). */
export const ACTION_TYPE_LABEL: Record<ActionType, string> = {
  GBP_PROFILE_UPDATE: "Profile update",
  GBP_REVIEW_REPLY: "Review reply",
  GBP_LOCAL_POST: "Google post",
  GBP_MEDIA_CREATE: "Photo",
  GBP_PLACE_ACTION_LINK: "Booking or ordering link",
  WEBSITE_GENERATE: "Website",
};

/**
 * Serializable action row for Home + top-bar sheet. Dates are ISO strings so
 * the client leaf can receive them across the server→client boundary.
 */
export type RecentActionItem = {
  id: string;
  title: string;
  type: ActionType;
  typeLabel: string;
  status: ActionStatus;
  statusLabel: string;
  href: string;
  /** ISO timestamp of `createdAt`. */
  createdAt: string;
  /** True when created within the last 24 hours (at load time). */
  isLast24h: boolean;
};

export type RecentActionsFeed = {
  last24h: readonly RecentActionItem[];
  earlier: readonly RecentActionItem[];
  /** Actions in the last 24h that still need the owner (approval or failed). */
  needsAttentionCount: number;
  /** Total actions in the last 24h window. */
  last24hCount: number;
  /**
   * Actions (last 24h + earlier in this feed) newer than the owner's last visit
   * to `/activity`. Drives the top-bar badge; cleared when they open the page.
   */
  unseenCount: number;
};

/**
 * Count feed rows created after the owner last opened Activity.
 * Missing/invalid `seenAtIso` means everything in the feed is unseen.
 */
export function countUnseenActions(
  feed: Pick<RecentActionsFeed, "last24h" | "earlier">,
  seenAtIso: string | null | undefined
): number {
  const seenMs = seenAtIso ? Date.parse(seenAtIso) : Number.NaN;
  const cutoff = Number.isFinite(seenMs) ? seenMs : 0;
  let n = 0;
  for (const item of feed.last24h) {
    if (Date.parse(item.createdAt) > cutoff) n += 1;
  }
  for (const item of feed.earlier) {
    if (Date.parse(item.createdAt) > cutoff) n += 1;
  }
  return n;
}

/**
 * Relative time for owner UI. Pure so unit tests can pin `now`.
 * Keeps strings short for phone rows.
 */
export function formatActionWhen(iso: string, now = new Date()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diffMs = now.getTime() - then;
  if (diffMs < 60_000) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

/** Build a feed item from a Prisma action row + 24h cutoff. */
export function toRecentActionItem(
  row: {
    id: string;
    type: ActionType;
    status: ActionStatus;
    createdAt: Date;
    recommendation: { title: string };
  },
  cutoff: Date
): RecentActionItem {
  return {
    id: row.id,
    title: row.recommendation.title,
    type: row.type,
    typeLabel: ACTION_TYPE_LABEL[row.type],
    status: row.status,
    statusLabel: ACTION_STATUS_LABEL[row.status],
    href: `/actions/${row.id}`,
    createdAt: row.createdAt.toISOString(),
    isLast24h: row.createdAt.getTime() >= cutoff.getTime(),
  };
}
