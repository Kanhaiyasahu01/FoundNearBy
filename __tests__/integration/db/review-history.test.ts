import { describeWithTestDatabase } from "@tests/helpers/test-database";
import type { GbpReview } from "@/server/channels/gbp/types";

const run = `rh_${Date.now().toString(36)}`;
const DAY = 24 * 60 * 60 * 1000;

/** A provider review `daysAgo` old, optionally answered `replyAfterMin` later. */
function review(
  id: string,
  stars: 1 | 2 | 3 | 4 | 5,
  daysAgo: number,
  replyAfterMin?: number
): GbpReview {
  const created = new Date(Date.now() - daysAgo * DAY);
  return {
    name: `accounts/1/locations/2/reviews/${run}_${id}`,
    reviewId: `${run}_${id}`,
    starRating: stars,
    comment: `comment ${id}`,
    reviewerDisplayName: "Asha",
    createTime: created.toISOString(),
    updateTime: created.toISOString(),
    replyComment: replyAfterMin === undefined ? null : "Thanks!",
    replyUpdateTime:
      replyAfterMin === undefined
        ? null
        : new Date(created.getTime() + replyAfterMin * 60_000).toISOString(),
  };
}

describeWithTestDatabase("review history (real database)", () => {
  const orgIds: string[] = [];

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: { name: `${run}-${label}`, category: "Salon", type: "STOREFRONT" },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("stores reviews once and updates in place when a reply appears", async () => {
    const { saveReviewSnapshots } = await import("@/server/reputation/review-store");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("sync");

    const first = await saveReviewSnapshots({
      businessId,
      isTestData: true,
      reviews: [review("a", 5, 2), review("b", 2, 3)],
    });
    expect(first).toEqual({ created: 2, updated: 0 });

    // Unchanged re-sync writes nothing.
    const again = await saveReviewSnapshots({
      businessId,
      isTestData: true,
      reviews: [review("a", 5, 2), review("b", 2, 3)],
    });
    expect(again).toEqual({ created: 0, updated: 0 });

    // A reply shows up on review "b": one update, no duplicate row.
    const replied = await saveReviewSnapshots({
      businessId,
      isTestData: true,
      reviews: [review("a", 5, 2), review("b", 2, 3, 45)],
    });
    expect(replied).toEqual({ created: 0, updated: 1 });
    const rows = await prisma.review.findMany({
      where: { businessId },
      select: { reviewId: true, replyComment: true, isTestData: true },
    });
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.reviewId.endsWith("_b"))?.replyComment).toBe("Thanks!");
    expect(rows.every((r) => r.isTestData)).toBe(true);
  });

  it("computes analytics for the window against the prior window, per tenant", async () => {
    const { saveReviewSnapshots } = await import("@/server/reputation/review-store");
    const { loadReviewAnalytics } = await import("@/server/reports/review-analytics");
    const mine = await seedBusiness("mine");
    const theirs = await seedBusiness("theirs");

    await saveReviewSnapshots({
      businessId: mine,
      isTestData: false,
      reviews: [
        review("n1", 5, 1, 20), // this week, answered in 20 min
        review("n2", 5, 2, 60), // this week, answered in 60 min
        review("n3", 1, 3), // this week, unanswered
        review("o1", 3, 10, 30), // prior week (7-14 days ago)
        review("old", 5, 60), // outside both windows
      ],
    });
    await saveReviewSnapshots({
      businessId: theirs,
      isTestData: false,
      reviews: [review("t1", 1, 1)],
    });

    const { reportWindow } = await import("@/server/reports/model");
    const a = await loadReviewAnalytics(mine, reportWindow("7", new Date(), "Asia/Kolkata"));
    expect(a.total).toBe(3);
    expect(a.averageRating).toBe(3.7); // (5 + 5 + 1) / 3
    expect(a.ratingChange).toBe(0.7); // prior week averaged 3.0
    expect(a.repliedPercent).toBe(67); // 2 of 3
    expect(a.medianReplyMinutes).toBe(40); // median of 20 and 60
    expect(a.replySampleSize).toBe(2);
    expect(a.distribution.find((d) => d.star === 1)?.count).toBe(1);
  });
});
