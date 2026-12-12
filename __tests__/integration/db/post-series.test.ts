import { describeWithTestDatabase } from "@tests/helpers/test-database";
import type { LocalPostPayload } from "@/server/posts/payload";

const run = `ps_${Date.now().toString(36)}`;

function payload(
  i: number,
  total: number,
  seriesId: string | undefined
): LocalPostPayload {
  return {
    summary: `Weekly tip ${i + 1}`,
    callToActionUrl: null,
    callToActionType: null,
    imageUrl: null,
    photoMediaName: null,
    event: null,
    offer: null,
    topicType: "STANDARD",
    scheduledFor: new Date(Date.UTC(2026, 10, 20 + i * 7, 10)).toISOString(),
    ...(seriesId
      ? { seriesId, seriesIndex: i + 1, seriesTotal: total }
      : {}),
  };
}

describeWithTestDatabase("post series (real database)", () => {
  const orgIds: string[] = [];

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
          },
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

  it("creates one waiting action per date, in order, with series labels", async () => {
    const { createPostActions } = await import("@/server/posts/series-store");
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("create");
    const payloads = [0, 1, 2].map((i) => payload(i, 3, "series-a"));

    const ids = await createPostActions({
      businessId,
      externalRef: "local:locations/1",
      title: "Schedule Google post",
      batch: "series-a",
      payloads,
    });

    expect(ids).toHaveLength(3);
    const rows = await prisma.action.findMany({
      where: { id: { in: ids } },
      select: { id: true, status: true, payload: true, recommendationId: true },
    });
    expect(rows.every((r) => r.status === "AWAITING_APPROVAL")).toBe(true);
    // ids come back in payload order
    const byId = new Map(rows.map((r) => [r.id, r.payload as LocalPostPayload]));
    expect(ids.map((id) => byId.get(id)?.summary)).toEqual([
      "Weekly tip 1",
      "Weekly tip 2",
      "Weekly tip 3",
    ]);
    expect(new Set(rows.map((r) => r.recommendationId)).size).toBe(3);
  });

  it("is idempotent for a repeated batch (unique key blocks a double create)", async () => {
    const { createPostActions } = await import("@/server/posts/series-store");
    const businessId = await seedBusiness("idem");
    const input = {
      businessId,
      externalRef: "local:locations/1",
      title: "Schedule Google post",
      batch: "series-idem",
      payloads: [payload(0, 1, undefined)],
    };
    await createPostActions(input);
    await expect(createPostActions(input)).rejects.toThrow();
  });

  it("finds only this business's waiting posts for a series id", async () => {
    const { createPostActions, findWaitingSeriesPosts } = await import(
      "@/server/posts/series-store"
    );
    const { transitionAction } = await import("@/server/actions/store");
    const mine = await seedBusiness("mine");
    const theirs = await seedBusiness("theirs");

    const common = {
      externalRef: "local:locations/1",
      title: "Schedule Google post",
      batch: "shared-series",
    };
    const myIds = await createPostActions({
      ...common,
      businessId: mine,
      payloads: [0, 1].map((i) => payload(i, 2, "shared-series")),
    });
    await createPostActions({
      ...common,
      businessId: theirs,
      payloads: [0, 1].map((i) => payload(i, 2, "shared-series")),
    });

    expect(await findWaitingSeriesPosts(mine, "shared-series")).toHaveLength(2);

    // Once approved a post is no longer "waiting".
    await transitionAction(myIds[0], "AWAITING_APPROVAL", "APPROVED", {
      approvedPayload: { summary: "x" },
      approvedAt: new Date(),
    });
    const waiting = await findWaitingSeriesPosts(mine, "shared-series");
    expect(waiting.map((w) => w.id)).toEqual([myIds[1]]);

    // Another series id matches nothing.
    expect(await findWaitingSeriesPosts(mine, "other-series")).toHaveLength(0);
  });

  it("builds the calendar from real rows", async () => {
    const { createPostActions } = await import("@/server/posts/series-store");
    const { loadPostCalendar } = await import("@/server/posts/calendar");
    const businessId = await seedBusiness("calendar");
    await createPostActions({
      businessId,
      externalRef: "local:locations/1",
      title: "Schedule Google post",
      batch: "series-cal",
      payloads: [0, 1, 2].map((i) => payload(i, 3, "series-cal")),
    });

    const calendar = await loadPostCalendar(businessId);
    expect(calendar.upcoming.map((p) => p.summary)).toEqual([
      "Weekly tip 1",
      "Weekly tip 2",
      "Weekly tip 3",
    ]);
    expect(calendar.seriesToApprove).toEqual([
      { seriesId: "series-cal", total: 3, waiting: 3 },
    ]);
  });
});
