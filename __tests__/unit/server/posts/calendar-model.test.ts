/**
 * @jest-environment node
 */
import {
  buildPostCalendar,
  type CalendarPostRow,
} from "@/server/posts/calendar-model";

function row(
  id: string,
  over: Partial<CalendarPostRow> & { payload?: Record<string, unknown> }
): CalendarPostRow {
  const { payload, ...rest } = over;
  return {
    id,
    status: "AWAITING_APPROVAL",
    payload: {
      summary: `Post ${id}`,
      callToActionUrl: null,
      topicType: "STANDARD",
      scheduledFor: null,
      ...payload,
    },
    approvedPayload: null,
    lastError: null,
    createdAt: new Date("2026-11-16T00:00:00.000Z"),
    ...rest,
  };
}

describe("buildPostCalendar", () => {
  it("carries the photo from the proposal, and the frozen one once approved", () => {
    const photo = "https://res.cloudinary.com/demo/image/upload/a.jpg";
    const cal = buildPostCalendar([
      row("waiting", { payload: { imageUrl: photo } }),
      row("none", {}),
    ]);
    expect(cal.upcoming.find((p) => p.id === "waiting")?.imageUrl).toBe(photo);
    expect(cal.upcoming.find((p) => p.id === "none")?.imageUrl).toBeNull();
  });

  it("orders upcoming posts by scheduled time", () => {
    const cal = buildPostCalendar([
      row("late", { payload: { scheduledFor: "2026-12-10T10:00:00.000Z" } }),
      row("soon", { payload: { scheduledFor: "2026-11-20T10:00:00.000Z" } }),
    ]);
    expect(cal.upcoming.map((p) => p.id)).toEqual(["soon", "late"]);
  });

  it("splits sent and failed posts into history, hides dismissed", () => {
    const cal = buildPostCalendar([
      row("a", { status: "VERIFIED" }),
      row("b", { status: "FAILED", lastError: "boom" }),
      row("c", { status: "DISMISSED" }),
      row("d", { status: "APPROVED" }),
    ]);
    expect(cal.upcoming.map((p) => p.id)).toEqual(["d"]);
    expect(cal.history.map((p) => p.id).sort()).toEqual(["a", "b"]);
  });

  it("reports series that still need approval", () => {
    const series = { seriesId: "s1", seriesTotal: 3 };
    const cal = buildPostCalendar([
      row("1", { payload: { ...series, seriesIndex: 1 } }),
      row("2", { payload: { ...series, seriesIndex: 2 } }),
      row("3", { status: "APPROVED", payload: { ...series, seriesIndex: 3 } }),
    ]);
    expect(cal.seriesToApprove).toEqual([
      { seriesId: "s1", total: 3, waiting: 2 },
    ]);
  });

  it("skips rows whose payload cannot be read", () => {
    const cal = buildPostCalendar([
      { ...row("bad", {}), payload: { nope: true } },
    ]);
    expect(cal.upcoming).toHaveLength(0);
  });

  it("prefers the frozen approved payload when present", () => {
    const cal = buildPostCalendar([
      {
        ...row("e", { status: "VERIFIED" }),
        approvedPayload: {
          summary: "Edited text",
          callToActionUrl: null,
          topicType: "STANDARD",
        },
      },
    ]);
    expect(cal.history[0]?.summary).toBe("Edited text");
  });
});
