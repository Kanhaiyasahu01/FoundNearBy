import {
  countUnseenActions,
  formatActionWhen,
  toRecentActionItem,
  type RecentActionItem,
} from "@/server/dashboard/recent-actions-model";

function item(
  id: string,
  createdAt: string,
  isLast24h: boolean
): RecentActionItem {
  return {
    id,
    title: id,
    type: "GBP_PROFILE_UPDATE",
    typeLabel: "Profile update",
    status: "VERIFIED",
    statusLabel: "Confirmed",
    href: `/actions/${id}`,
    createdAt,
    isLast24h,
  };
}

describe("formatActionWhen", () => {
  const now = new Date("2026-11-18T12:00:00.000Z");

  it("formats recent buckets", () => {
    expect(formatActionWhen("2026-11-18T11:59:30.000Z", now)).toBe("Just now");
    expect(formatActionWhen("2026-11-18T11:40:00.000Z", now)).toBe("20m ago");
    expect(formatActionWhen("2026-11-18T09:00:00.000Z", now)).toBe("3h ago");
    expect(formatActionWhen("2026-11-17T12:00:00.000Z", now)).toBe("Yesterday");
    expect(formatActionWhen("2026-11-15T12:00:00.000Z", now)).toBe("3d ago");
  });
});

describe("toRecentActionItem", () => {
  it("marks last-24h vs earlier from the cutoff", () => {
    const cutoff = new Date("2026-11-17T12:00:00.000Z");
    const recent = toRecentActionItem(
      {
        id: "a1",
        type: "GBP_REVIEW_REPLY",
        status: "AWAITING_APPROVAL",
        createdAt: new Date("2026-11-18T10:00:00.000Z"),
        recommendation: { title: "Reply to a customer" },
      },
      cutoff
    );
    const older = toRecentActionItem(
      {
        id: "a2",
        type: "GBP_PROFILE_UPDATE",
        status: "VERIFIED",
        createdAt: new Date("2026-11-16T10:00:00.000Z"),
        recommendation: { title: "Update website" },
      },
      cutoff
    );

    expect(recent.isLast24h).toBe(true);
    expect(recent.typeLabel).toBe("Review reply");
    expect(recent.href).toBe("/actions/a1");
    expect(older.isLast24h).toBe(false);
    expect(older.typeLabel).toBe("Profile update");
  });
});

describe("countUnseenActions", () => {
  it("counts everything when never seen", () => {
    expect(
      countUnseenActions(
        {
          last24h: [item("a", "2026-11-18T10:00:00.000Z", true)],
          earlier: [item("b", "2026-11-10T10:00:00.000Z", false)],
        },
        null
      )
    ).toBe(2);
  });

  it("only counts items newer than seenAt", () => {
    expect(
      countUnseenActions(
        {
          last24h: [
            item("a", "2026-11-18T11:00:00.000Z", true),
            item("b", "2026-11-18T08:00:00.000Z", true),
          ],
          earlier: [],
        },
        "2026-11-18T09:00:00.000Z"
      )
    ).toBe(1);
  });
});
