/**
 * @jest-environment node
 */
import { isPilotDailyDue, PILOT_DAILY_INTERVAL_MS } from "@/server/pilot/policy";

describe("isPilotDailyDue", () => {
  it("is due when never run", () => {
    expect(isPilotDailyDue(null)).toBe(true);
  });

  it("is not due inside the 24h window", () => {
    const now = new Date("2026-11-16T12:00:00Z");
    const last = new Date(now.getTime() - PILOT_DAILY_INTERVAL_MS / 2);
    expect(isPilotDailyDue(last, now)).toBe(false);
  });

  it("is due after the interval", () => {
    const now = new Date("2026-11-16T12:00:00Z");
    const last = new Date(now.getTime() - PILOT_DAILY_INTERVAL_MS);
    expect(isPilotDailyDue(last, now)).toBe(true);
  });
});
