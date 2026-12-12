import "server-only";

import { prisma } from "@/lib/prisma";
import { readListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import { pointsToGain, type StoredScan } from "@/server/optimization/rules";
import { buildWeeklyPlan, weekStartOf, type WeeklyPlan } from "@/server/optimization/weekly-plan";

const DAY_MS = 86_400_000;

/**
 * Read this week's facts from our own database and build the plan: synced reviews, the review
 * link, what was sent to Google this week, and the stored scan's last-photo and last-post times
 * (the worker read those from Google). No Google call, so Home and the worker share it. `now`
 * and the time zone decide the week through the one shared `weekStartOf`.
 */
export async function loadWeeklyPlan(
  businessId: string,
  scan: StoredScan | null,
  now: Date,
  timeZone: string,
  /** Reply drafts waiting for the owner (the caller usually has this already). */
  repliesWaitingForOwner: number
): Promise<{ plan: WeeklyPlan; weekKey: string }> {
  const { start, key } = weekStartOf(now, timeZone);
  const [gate, unansweredOverTwoDays, newReviewsThisWeek, link, sentThisWeek, pendingPosts] = await Promise.all([
    readListingVerificationGate(businessId),
    prisma.review.count({ where: { businessId, replyComment: null, reviewedAt: { lt: new Date(now.getTime() - 2 * DAY_MS) } } }),
    prisma.review.count({ where: { businessId, reviewedAt: { gte: start } } }),
    prisma.reviewRequestLink.findUnique({ where: { businessId }, select: { lastClickedAt: true } }),
    prisma.action.findMany({
      where: {
        businessId,
        type: { in: ["GBP_MEDIA_CREATE", "GBP_LOCAL_POST"] },
        status: { in: ["SUBMITTED", "VERIFIED"] },
        submittedAt: { gte: start },
      },
      select: { type: true },
      take: 10,
    }),
    // Posts not sent yet: waiting for the owner's OK, or approved and waiting for their scheduled time.
    prisma.action.findMany({
      where: { businessId, type: "GBP_LOCAL_POST", status: { in: ["AWAITING_APPROVAL", "APPROVED", "RUNNING"] } },
      select: { status: true, payload: true },
      take: 20,
    }),
  ]);

  // An approved post counts for this week when its scheduled time falls inside the week.
  const weekEnd = start.getTime() + 7 * DAY_MS;
  const postScheduledThisWeek = pendingPosts.some((post) => {
    if (post.status === "AWAITING_APPROVAL") return false;
    const when = (post.payload as { scheduledFor?: unknown } | null)?.scheduledFor;
    const time = typeof when === "string" ? new Date(when).getTime() : Number.NaN;
    return Number.isFinite(time) && time >= start.getTime() && time < weekEnd;
  });
  const postsWaitingForOwner = pendingPosts.filter((post) => post.status === "AWAITING_APPROVAL").length;

  const since = start.getTime();
  const seenSince = (iso: string | null | undefined) => Boolean(iso) && new Date(iso as string).getTime() >= since;
  const gains = scan?.score !== undefined && scan !== null ? pointsToGain(scan.results, scan.score) : {};

  const plan = buildWeeklyPlan({
    locked: gate.blocked,
    unansweredOverTwoDays,
    repliesWaitingForOwner,
    reviewLinkOpenedThisWeek: Boolean(link?.lastClickedAt && link.lastClickedAt.getTime() >= since),
    newReviewsThisWeek,
    photoThisWeek: sentThisWeek.some((a) => a.type === "GBP_MEDIA_CREATE") || seenSince(scan?.stats.newestPhotoAt),
    postThisWeek: sentThisWeek.some((a) => a.type === "GBP_LOCAL_POST") || seenSince(scan?.stats.newestPostAt),
    postScheduledThisWeek,
    postsWaitingForOwner,
    gains,
  });
  return { plan, weekKey: key };
}
