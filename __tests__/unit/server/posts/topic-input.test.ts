/**
 * @jest-environment node
 */
import { readPostTopic } from "@/server/posts/topic-input";

const NOW = new Date("2026-11-16T10:00:00Z");

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

const eventFields = {
  topic: "event",
  eventTitle: "Diwali open house",
  eventStartDate: "2026-11-20",
  eventStartTime: "18:00",
  eventEndDate: "2026-11-20",
  eventEndTime: "21:00",
};

describe("readPostTopic", () => {
  it("treats a missing or 'update' topic as a plain post and ignores stray fields", () => {
    for (const topic of [undefined, "update", "weird"]) {
      const fields: Record<string, string> = { eventTitle: "ignored" };
      if (topic) fields.topic = topic;
      expect(readPostTopic(form(fields), NOW)).toEqual({
        ok: true,
        topicType: "STANDARD",
        event: null,
        offer: null,
      });
    }
  });

  it("reads an event", () => {
    const result = readPostTopic(form(eventFields), NOW);
    expect(result).toEqual({
      ok: true,
      topicType: "EVENT",
      event: {
        title: "Diwali open house",
        startDate: "2026-11-20",
        startTime: "18:00",
        endDate: "2026-11-20",
        endTime: "21:00",
      },
      offer: null,
    });
  });

  it("reads an offer with optional coupon, link and terms", () => {
    const result = readPostTopic(
      form({
        ...eventFields,
        topic: "offer",
        offerCode: "DIWALI10",
        offerUrl: "https://example.com/offer",
        offerTerms: "Valid on dine-in only",
      }),
      NOW
    );
    expect(result).toMatchObject({
      ok: true,
      topicType: "OFFER",
      offer: {
        couponCode: "DIWALI10",
        redeemUrl: "https://example.com/offer",
        terms: "Valid on dine-in only",
      },
    });
  });

  it("allows empty times and empty offer extras", () => {
    const result = readPostTopic(
      form({ ...eventFields, topic: "offer", eventStartTime: "", eventEndTime: "" }),
      NOW
    );
    expect(result).toMatchObject({
      ok: true,
      event: { startTime: null, endTime: null },
      offer: { couponCode: null, redeemUrl: null, terms: null },
    });
  });

  it.each([
    ["a missing title", { eventTitle: "" }],
    ["a title over 58 characters", { eventTitle: "x".repeat(59) }],
    ["a missing start date", { eventStartDate: "" }],
    ["an end before the start", { eventEndDate: "2026-11-19" }],
    ["a start date in the past", { eventStartDate: "2026-11-01", eventEndDate: "2026-11-02" }],
    ["a start more than a year out", { eventStartDate: "2028-01-01", eventEndDate: "2028-01-02" }],
  ])("rejects %s", (_name, override) => {
    const result = readPostTopic(form({ ...eventFields, ...override }), NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  it("tolerates yesterday's UTC date for a phone in a timezone ahead of the server", () => {
    const result = readPostTopic(
      form({ ...eventFields, eventStartDate: "2026-11-15", eventEndDate: "2026-11-15" }),
      NOW
    );
    expect(result.ok).toBe(true);
  });

  it("rejects an offer link that is not https", () => {
    const result = readPostTopic(
      form({ ...eventFields, topic: "offer", offerUrl: "http://example.com" }),
      NOW
    );
    expect(result.ok).toBe(false);
  });

  it("rejects an oversized coupon code", () => {
    const result = readPostTopic(
      form({ ...eventFields, topic: "offer", offerCode: "C".repeat(59) }),
      NOW
    );
    expect(result.ok).toBe(false);
  });
});
