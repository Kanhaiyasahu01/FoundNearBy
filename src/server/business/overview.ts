import "server-only";

import { prisma } from "@/lib/prisma";
import { Channel } from "@/generated/prisma/enums";

export type LocationOverview = {
  /** Reviews with no reply yet (synced copy; may lag Google by the sync interval). */
  unansweredReviews: number;
  /** Drafts and changes waiting for the owner's approval. */
  awaitingApproval: number;
  /** Google link state for this business. */
  google: "not-linked" | "connected" | "verified" | "unverified";
};

const EMPTY: LocationOverview = {
  unansweredReviews: 0,
  awaitingApproval: 0,
  google: "not-linked",
};

/**
 * Per-business counts for the "All locations" overview in THREE queries total
 * (two grouped counts and one link read), however many businesses there are.
 * Callers pass ids from the already-authorised workspace, never client input.
 * Profile health is intentionally not run per business here (it is several
 * queries each); the active business still shows it on the dashboard.
 */
export async function loadLocationsOverview(
  businessIds: readonly string[]
): Promise<ReadonlyMap<string, LocationOverview>> {
  if (businessIds.length === 0) return new Map();
  const ids = [...businessIds];

  const [awaiting, unreplied, links] = await Promise.all([
    prisma.action.groupBy({
      by: ["businessId"],
      where: { businessId: { in: ids }, status: "AWAITING_APPROVAL" },
      _count: { _all: true },
    }),
    prisma.review.groupBy({
      by: ["businessId"],
      where: { businessId: { in: ids }, replyComment: null },
      _count: { _all: true },
    }),
    prisma.channelProfile.findMany({
      where: {
        channel: Channel.GOOGLE_BUSINESS_PROFILE,
        location: { businessId: { in: ids } },
      },
      select: {
        status: true,
        listingVerification: true,
        location: { select: { businessId: true } },
      },
    }),
  ]);

  const result = new Map<string, LocationOverview>(
    ids.map((id) => [id, { ...EMPTY }])
  );
  for (const row of awaiting) {
    const entry = result.get(row.businessId);
    if (entry) entry.awaitingApproval = row._count._all;
  }
  for (const row of unreplied) {
    const entry = result.get(row.businessId);
    if (entry) entry.unansweredReviews = row._count._all;
  }
  for (const link of links) {
    const entry = result.get(link.location.businessId);
    if (!entry || link.status !== "CONNECTED") continue;
    entry.google =
      link.listingVerification === "VERIFIED"
        ? "verified"
        : link.listingVerification === "UNVERIFIED"
          ? "unverified"
          : "connected";
  }
  return result;
}
