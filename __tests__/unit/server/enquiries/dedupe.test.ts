/**
 * @jest-environment node
 */
import {
  LEAD_THREAD_MAX,
  leadDedupeKey,
  mergeLeadMessage,
} from "@/server/enquiries/dedupe";

describe("leadDedupeKey", () => {
  it("is stable for the same phone on the same UTC day", () => {
    const now = new Date("2026-11-17T15:00:00Z");
    expect(leadDedupeKey("b1", "+919876543210", now)).toBe(
      "b1:+919876543210:2026-11-17"
    );
  });

  it("changes on the next UTC day", () => {
    const a = leadDedupeKey("b1", "+919876543210", new Date("2026-11-17T23:00:00Z"));
    const b = leadDedupeKey("b1", "+919876543210", new Date("2026-11-18T01:00:00Z"));
    expect(a).not.toBe(b);
  });

  it("differs by phone", () => {
    const now = new Date("2026-11-17T12:00:00Z");
    expect(leadDedupeKey("b1", "+919876543210", now)).not.toBe(
      leadDedupeKey("b1", "+919876543211", now)
    );
  });
});

describe("mergeLeadMessage", () => {
  it("uses the incoming text when there is no earlier message", () => {
    expect(mergeLeadMessage(null, "Need a haircut")).toBe("Need a haircut");
  });

  it("appends a different same-day follow-up", () => {
    expect(mergeLeadMessage("Need a haircut", "Also colour")).toBe(
      "Need a haircut\n—\nAlso colour"
    );
  });

  it("ignores a repeat of text already stored (double tap)", () => {
    expect(mergeLeadMessage("Need a haircut", "Need a haircut")).toBe(
      "Need a haircut"
    );
  });

  it("stays bounded so a spammer cannot grow the row", () => {
    const big = "x".repeat(LEAD_THREAD_MAX);
    expect(mergeLeadMessage(big, "more").length).toBeLessThanOrEqual(
      LEAD_THREAD_MAX
    );
  });
});
