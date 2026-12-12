import {
  AlertTriangleIcon,
  BadgeCheckIcon,
  CameraIcon,
  ChevronRightIcon,
  EyeIcon,
  InboxIcon,
  StarIcon,
} from "lucide-react";
import Link from "next/link";
import type { AttentionItem } from "@/server/attention/feed";

/**
 * Home shows the most urgent rows; "All actions" has the rest. Six, so every kind of row can show at once
 * (failed, verify, changed, enquiries, a photo, a review to ask for) and none is hidden behind another.
 */
const VISIBLE_ROWS = 6;

type AttentionFeedProps = {
  items: readonly AttentionItem[];
  failedCount: number;
  verifyListingCount?: number;
  /** Changes made on Google outside FoundNearBy that nobody has looked at yet. */
  listingChangeCount?: number;
};

/**
 * Home “Needs you” card: what is NOT an approval (failed sends, verify the listing, changes made
 * on Google, new enquiries). Approvals are in "Ready for your OK". Capped to a few rows so a
 * backlog cannot push the rest of Home below the fold.
 */
export function AttentionFeed({
  items,
  failedCount,
  verifyListingCount = 0,
  listingChangeCount = 0,
}: AttentionFeedProps) {
  // Approvals (and replies to unhappy customers, which are approvals too) live in "Ready for your
  // OK" now, so they are not listed or counted here a second time. This card keeps what is NOT
  // an approval: failed sends, verification, changes made on Google, new enquiries.
  const rows = items.filter((item) => item.kind !== "awaiting_approval" && item.kind !== "low_star_review");
  if (rows.length === 0) return null;

  const summaryParts: string[] = [];
  if (listingChangeCount > 0) {
    summaryParts.push(`${listingChangeCount} changed on Google`);
  }
  if (verifyListingCount > 0) {
    summaryParts.push(`${verifyListingCount} to verify`);
  }
  if (failedCount > 0) {
    summaryParts.push(`${failedCount} failed`);
  }
  const shown = rows.slice(0, VISIBLE_ROWS);

  return (
    <section className="rounded-3xl border border-line bg-card p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-ink">
            Needs you
          </h2>
          {summaryParts.length > 0 ? (
            <p className="text-xs text-brand-muted">
              {summaryParts.join(" · ")}
            </p>
          ) : null}
        </div>
        <Link
          href="/tools/actions"
          className="inline-flex min-h-11 shrink-0 items-center text-xs font-semibold text-brand-muted active:text-ink lg:hover:text-ink"
        >
          All actions
        </Link>
      </div>
      <ul className="mt-1 flex flex-col xl:grid xl:grid-cols-3 xl:gap-2">
        {shown.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              className="flex min-h-14 items-center gap-3 rounded-2xl px-2 py-2 active:bg-lime/30 xl:border xl:border-line xl:hover:border-ink"
            >
              <span
                className={
                  item.kind === "failed"
                    ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                    : item.kind === "low_star_review" ||
                        item.kind === "listing_changed"
                      ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-800"
                      : item.kind === "verify_listing"
                        ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-lime/50 text-accent-ink"
                        : "flex size-10 shrink-0 items-center justify-center rounded-full bg-lime/50 text-accent-ink"
                }
              >
                {item.kind === "failed" ? (
                  <AlertTriangleIcon className="size-4" />
                ) : item.kind === "low_star_review" || item.kind === "ask_reviews" ? (
                  <StarIcon className="size-4" />
                ) : item.kind === "new_enquiries" ? (
                  <InboxIcon className="size-4" />
                ) : item.kind === "add_photo" ? (
                  <CameraIcon className="size-4" />
                ) : item.kind === "listing_changed" ? (
                  <EyeIcon className="size-4" />
                ) : item.kind === "verify_listing" ? (
                  <BadgeCheckIcon className="size-4" />
                ) : (
                  <ChevronRightIcon className="size-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">
                  {item.title}
                </span>
                <span className="mt-0.5 block truncate text-xs text-brand-muted">
                  {item.detail}
                </span>
              </span>
              <ChevronRightIcon className="size-5 shrink-0 text-brand-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
