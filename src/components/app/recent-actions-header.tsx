import { BellIcon } from "lucide-react";
import Link from "next/link";
import { getWorkspace } from "@/server/business/access";
import { loadRecentActionsFeed } from "@/server/dashboard/recent-actions";

/**
 * Top-bar Activity control: links to `/activity` (not a popup). Badge shows
 * unseen actions; opening the page stamps a cookie and clears the count.
 */
export async function RecentActionsHeader() {
  const workspace = await getWorkspace();
  const businessId = workspace?.business?.id;
  if (!businessId) {
    return (
      <span
        className="inline-flex size-11 items-center justify-center rounded-full bg-transparent"
        aria-hidden
      />
    );
  }

  const feed = await loadRecentActionsFeed(businessId);
  const unseen = feed.unseenCount;
  const badge =
    unseen > 0 ? (unseen > 9 ? "9+" : String(unseen)) : null;

  return (
    <Link
      href="/activity"
      className="relative inline-flex size-11 min-h-11 min-w-11 items-center justify-center rounded-full text-ink transition active:bg-lime/30 lg:hover:bg-lime/20"
      aria-label={
        unseen > 0 ? `Activity, ${unseen} new` : "Activity"
      }
    >
      <BellIcon className="size-5" aria-hidden />
      {badge ? (
        <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold leading-none text-lime">
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

/** Same footprint while the header Suspense resolves (no layout shift). */
export function RecentActionsHeaderSkeleton() {
  return <div className="size-11 shrink-0 rounded-full bg-paper-deep" aria-hidden />;
}
