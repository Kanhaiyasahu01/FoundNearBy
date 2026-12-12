/**
 * @jest-environment node
 */
import {
  buildActivityReport,
  isEmptyReport,
  parseReportRange,
  reportRangeDays,
  reportRangePhrase,
  reportSince,
  reportWindow,
  REPORT_RANGES,
  REPORT_RANGE_LABEL,
  type ActivityGroup,
} from "@/server/reports/model";

const g = (over: Partial<ActivityGroup>): ActivityGroup => ({
  type: "GBP_REVIEW_REPLY",
  status: "VERIFIED",
  autoApproved: false,
  count: 1,
  ...over,
});

describe("parseReportRange", () => {
  it("accepts today, 7 and 28 and defaults to 7", () => {
    expect(parseReportRange("today")).toBe("today");
    expect(parseReportRange(" TODAY ")).toBe("today");
    expect(parseReportRange("28")).toBe("28");
    expect(parseReportRange(["7"])).toBe("7");
    expect(parseReportRange("90")).toBe("7");
    expect(parseReportRange(undefined)).toBe("7");
    expect(parseReportRange("")).toBe("7");
  });

  it("opens the 28-day report for an old link that says 30", () => {
    expect(parseReportRange("30")).toBe("28");
  });
});

describe("reportRange helpers", () => {
  it("says the period in plain words and has a label for each", () => {
    expect(REPORT_RANGES).toEqual(["today", "7", "28"]);
    expect(REPORT_RANGE_LABEL).toEqual({ today: "Today", "7": "Last 7 days", "28": "Last 28 days" });
    expect(reportRangePhrase("today")).toBe("today");
    expect(reportRangePhrase("28")).toBe("in the last 28 days");
  });

  it("has whole days for 7 and 28 and none for today", () => {
    expect(reportRangeDays("today")).toBeNull();
    expect(reportRangeDays("7")).toBe(7);
    expect(reportRangeDays("28")).toBe(28);
  });
});

describe("reportWindow", () => {
  it("counts 7 and 28 days back from now, compared with the same number before", () => {
    const now = new Date("2026-11-26T12:00:00.000Z");
    expect(reportWindow("7", now, "Asia/Kolkata")).toEqual({
      since: new Date("2026-11-19T12:00:00.000Z"),
      priorSince: new Date("2026-11-12T12:00:00.000Z"),
    });
    expect(reportWindow("28", now, "Asia/Kolkata").since.toISOString()).toBe("2026-10-29T12:00:00.000Z");
    expect(reportWindow("28", now, "Asia/Kolkata").priorSince.toISOString()).toBe("2026-10-01T12:00:00.000Z");
  });

  it("makes Today start at midnight India, compared with yesterday", () => {
    // 10:00 UTC on 26 Nov is 15:30 in India: today began at 00:00 IST = 18:30 UTC on the 25th.
    const result = reportWindow("today", new Date("2026-11-26T10:00:00.000Z"), "Asia/Kolkata");
    expect(result.since.toISOString()).toBe("2026-11-25T18:30:00.000Z");
    expect(result.priorSince.toISOString()).toBe("2026-11-24T18:30:00.000Z");
  });

  it("follows the India date, not the UTC date, just after midnight in India", () => {
    // 19:00 UTC on 25 Nov is 00:30 on 26 Nov in India: "today" has only just begun.
    const result = reportWindow("today", new Date("2026-11-25T19:00:00.000Z"), "Asia/Kolkata");
    expect(result.since.toISOString()).toBe("2026-11-25T18:30:00.000Z");
  });

  it("uses the business's own time zone", () => {
    const result = reportWindow("today", new Date("2026-11-26T10:00:00.000Z"), "America/New_York");
    expect(result.since.toISOString()).toBe("2026-11-26T05:00:00.000Z");
  });
});

describe("reportSince", () => {
  it("goes back whole days", () => {
    const now = new Date("2026-11-16T12:00:00.000Z");
    expect(reportSince(7, now).toISOString()).toBe("2026-11-09T12:00:00.000Z");
  });
});

describe("buildActivityReport", () => {
  it("only calls VERIFIED work confirmed; SUBMITTED is just sent", () => {
    const report = buildActivityReport([
      g({ status: "VERIFIED", count: 3 }),
      g({ status: "SUBMITTED", count: 2 }),
    ]);
    const replies = report.lines.find((l) => l.key === "replies");
    expect(replies?.confirmed).toBe(3);
    expect(replies?.sent).toBe(2);
  });

  it("buckets queued, waiting and failed; hides dismissed", () => {
    const report = buildActivityReport([
      g({ type: "GBP_LOCAL_POST", status: "APPROVED" }),
      g({ type: "GBP_LOCAL_POST", status: "RUNNING" }),
      g({ type: "GBP_LOCAL_POST", status: "AWAITING_APPROVAL", count: 4 }),
      g({ type: "GBP_LOCAL_POST", status: "FAILED" }),
      g({ type: "GBP_LOCAL_POST", status: "DISMISSED", count: 9 }),
    ]);
    const posts = report.lines.find((l) => l.key === "posts");
    expect(posts).toMatchObject({
      queued: 2,
      waiting: 4,
      failed: 1,
      confirmed: 0,
      sent: 0,
    });
  });

  it("splits autopilot from owner-approved work that reached Google", () => {
    const report = buildActivityReport([
      g({ autoApproved: true, status: "VERIFIED", count: 5 }),
      g({ autoApproved: false, status: "SUBMITTED", count: 2 }),
      // Not sent yet: counted on its line, not in the approval split.
      g({ autoApproved: true, status: "APPROVED", count: 7 }),
    ]);
    expect(report.autoApproved).toBe(5);
    expect(report.ownerApproved).toBe(2);
  });

  it("flags an empty window", () => {
    expect(isEmptyReport(buildActivityReport([]))).toBe(true);
    expect(isEmptyReport(buildActivityReport([g({})]))).toBe(false);
  });
});
