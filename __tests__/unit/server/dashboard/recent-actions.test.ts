/**
 * @jest-environment node
 */

const findMany = jest.fn();
const cookieGet = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: {
    action: {
      findMany: (...args: unknown[]) => findMany(...args),
    },
  },
}));

jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => cookieGet(name),
  }),
}));

import { loadRecentActionsFeed } from "@/server/dashboard/recent-actions";

describe("loadRecentActionsFeed", () => {
  beforeEach(() => {
    findMany.mockReset();
    cookieGet.mockReset();
    cookieGet.mockReturnValue(undefined);
  });

  it("splits last 24h from earlier and counts unseen", async () => {
    const now = new Date("2026-11-18T12:00:00.000Z");
    findMany.mockResolvedValue([
      {
        id: "new-wait",
        type: "GBP_REVIEW_REPLY",
        status: "AWAITING_APPROVAL",
        createdAt: new Date("2026-11-18T10:00:00.000Z"),
        recommendation: { title: "Reply now" },
      },
      {
        id: "new-ok",
        type: "GBP_LOCAL_POST",
        status: "VERIFIED",
        createdAt: new Date("2026-11-18T08:00:00.000Z"),
        recommendation: { title: "Post confirmed" },
      },
      {
        id: "old",
        type: "GBP_PROFILE_UPDATE",
        status: "VERIFIED",
        createdAt: new Date("2026-11-10T08:00:00.000Z"),
        recommendation: { title: "Old website" },
      },
    ]);

    const feed = await loadRecentActionsFeed("biz_1", now);

    expect(findMany).toHaveBeenCalledTimes(1);
    expect(feed.last24h).toHaveLength(2);
    expect(feed.earlier).toHaveLength(1);
    expect(feed.last24hCount).toBe(2);
    expect(feed.needsAttentionCount).toBe(1);
    expect(feed.unseenCount).toBe(3);
    expect(feed.earlier[0]?.id).toBe("old");
  });

  it("unseenCount ignores actions at or before the seen cookie", async () => {
    const now = new Date("2026-11-18T12:00:00.000Z");
    cookieGet.mockReturnValue({ value: "2026-11-18T09:00:00.000Z" });
    findMany.mockResolvedValue([
      {
        id: "after",
        type: "GBP_REVIEW_REPLY",
        status: "AWAITING_APPROVAL",
        createdAt: new Date("2026-11-18T10:00:00.000Z"),
        recommendation: { title: "After visit" },
      },
      {
        id: "before",
        type: "GBP_LOCAL_POST",
        status: "VERIFIED",
        createdAt: new Date("2026-11-18T08:00:00.000Z"),
        recommendation: { title: "Before visit" },
      },
    ]);

    const feed = await loadRecentActionsFeed("biz_1", now);
    expect(feed.unseenCount).toBe(1);
    expect(feed.last24hCount).toBe(2);
  });
});
