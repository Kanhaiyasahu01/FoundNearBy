import "server-only";

import { prisma } from "@/lib/prisma";
import type { GbpReview } from "@/server/channels/gbp/types";
import {
  diffReviewSnapshots,
  toReviewSnapshot,
  type ReviewSnapshot,
} from "@/server/reputation/review-snapshot";

/** Hard bound on rows read/written per sync so a huge listing cannot stall a job. */
const SNAPSHOT_MAX = 500;

/**
 * Mirror the provider's reviews into our `Review` table. One read of what we
 * already hold, one `createMany` for new reviews, and one transaction of
 * updates only for reviews whose content changed. Read-only with respect to
 * Google; never touches the reply workflow (Actions).
 */
export async function saveReviewSnapshots(input: {
  businessId: string;
  reviews: readonly GbpReview[];
  isTestData: boolean;
}): Promise<{ created: number; updated: number }> {
  const incoming = input.reviews
    .slice(0, SNAPSHOT_MAX)
    .map(toReviewSnapshot)
    .filter((s): s is ReviewSnapshot => s !== null);
  if (incoming.length === 0) return { created: 0, updated: 0 };

  const rows = await prisma.review.findMany({
    where: {
      businessId: input.businessId,
      reviewId: { in: incoming.map((s) => s.reviewId) },
    },
    select: {
      reviewId: true,
      reviewName: true,
      starRating: true,
      comment: true,
      reviewerName: true,
      reviewedAt: true,
      replyComment: true,
      repliedAt: true,
    },
  });
  const existing = new Map(rows.map((r) => [r.reviewId, r]));
  const { toCreate, toUpdate } = diffReviewSnapshots(existing, incoming);

  const now = new Date();
  await prisma.$transaction([
    prisma.review.createMany({
      data: toCreate.map((s) => ({
        ...s,
        businessId: input.businessId,
        isTestData: input.isTestData,
        lastSyncedAt: now,
      })),
      skipDuplicates: true,
    }),
    ...toUpdate.map((s) =>
      prisma.review.update({
        where: {
          businessId_reviewId: {
            businessId: input.businessId,
            reviewId: s.reviewId,
          },
        },
        data: {
          starRating: s.starRating,
          comment: s.comment,
          reviewerName: s.reviewerName,
          replyComment: s.replyComment,
          repliedAt: s.repliedAt,
          reviewName: s.reviewName,
          isTestData: input.isTestData,
          lastSyncedAt: now,
        },
      })
    ),
  ]);

  return { created: toCreate.length, updated: toUpdate.length };
}
