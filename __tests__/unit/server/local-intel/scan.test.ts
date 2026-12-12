import { SCAN_JOB } from "@/server/local-intel/config/scan-settings";
import {
  ACTIVE_RUN_STATUSES,
  RUN_STATUSES,
  correlationKey,
  decideRunVerdict,
  isPastGiveUp,
  isTerminalStatus,
  pollDelayMs,
  type PointProgress,
} from "@/server/local-intel/core/scan";

const p = (submission: PointProgress["submission"], state: PointProgress["state"]): PointProgress => ({ submission, state });

describe("decideRunVerdict", () => {
  it("is in progress while any point waits to be submitted, is being submitted, or waits for its result", () => {
    expect(decideRunVerdict([p("pending", "pending"), p("submitted", "ok")])).toBe("IN_PROGRESS");
    expect(decideRunVerdict([p("submitting", "pending")])).toBe("IN_PROGRESS");
    expect(decideRunVerdict([p("submitted", "pending"), p("submitted", "ok")])).toBe("IN_PROGRESS");
  });

  it("succeeds when every point is scored", () => {
    expect(decideRunVerdict([p("submitted", "ok"), p("submitted", "ok")])).toBe("SUCCEEDED");
  });

  it("is partial when some points are scored and the rest are settled without a result", () => {
    expect(decideRunVerdict([p("submitted", "ok"), p("rejected", "failed"), p("unknown", "failed"), p("submitted", "failed")])).toBe("PARTIAL");
  });

  it("fails when nothing was scored, and when there are no points", () => {
    expect(decideRunVerdict([p("rejected", "failed"), p("unknown", "failed")])).toBe("FAILED");
    expect(decideRunVerdict([])).toBe("FAILED");
  });

  it("treats a failed point as settled even if it was claimed for submitting and never recorded", () => {
    expect(decideRunVerdict([p("submitting", "failed"), p("submitting", "failed")])).toBe("FAILED");
    expect(decideRunVerdict([p("submitting", "failed"), p("submitted", "ok")])).toBe("PARTIAL");
  });

  it("still waits when a failed point sits beside one that is pending", () => {
    expect(decideRunVerdict([p("rejected", "failed"), p("pending", "pending")])).toBe("IN_PROGRESS");
  });
});

describe("run statuses", () => {
  it("knows which statuses are final and which are active", () => {
    for (const s of ["SUCCEEDED", "PARTIAL", "FAILED", "CANCELLED"]) expect(isTerminalStatus(s)).toBe(true);
    for (const s of ["QUEUED", "SUBMITTING", "COLLECTING"]) expect(isTerminalStatus(s)).toBe(false);
    expect(isTerminalStatus("nonsense")).toBe(false);
    expect([...ACTIVE_RUN_STATUSES].sort()).toEqual(["COLLECTING", "QUEUED", "SUBMITTING"]);
    expect(RUN_STATUSES).toHaveLength(7);
  });
});

describe("polling and giving up", () => {
  it("looks soon the first time, then steadily", () => {
    expect(pollDelayMs(0)).toBe(SCAN_JOB.firstPollMs);
    expect(pollDelayMs(1)).toBe(SCAN_JOB.laterPollMs);
    expect(pollDelayMs(50)).toBe(SCAN_JOB.laterPollMs);
  });

  it("gives up only after the configured time, to the millisecond", () => {
    const created = new Date("2026-12-01T00:00:00Z");
    expect(isPastGiveUp(created, new Date(created.getTime() + SCAN_JOB.giveUpMs))).toBe(false);
    expect(isPastGiveUp(created, new Date(created.getTime() + SCAN_JOB.giveUpMs + 1))).toBe(true);
    expect(isPastGiveUp(created, created)).toBe(false);
  });
});

describe("correlationKey", () => {
  it("is runId:keyword:row:col with the keyword made safe", () => {
    expect(correlationKey("run1", "Pharmacy Near Me!", 2, 5)).toBe("run1:pharmacy-near-me:2:5");
  });

  it("keeps a long or non-latin keyword inside the provider's limit and unique per point", () => {
    const long = correlationKey("c".repeat(25), "x".repeat(500), 12, 12);
    expect(long.length).toBeLessThanOrEqual(255);
    const hindi = correlationKey("run1", "दवा की दुकान", 0, 0);
    expect(hindi).toBe("run1::0:0");
    expect(correlationKey("run1", "a", 0, 1)).not.toBe(correlationKey("run1", "a", 1, 0));
  });
});
