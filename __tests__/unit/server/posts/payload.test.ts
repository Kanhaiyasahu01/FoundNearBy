/**
 * @jest-environment node
 */
import {
  localPostPayloadSchema,
  parsePostScheduleInput,
} from "@/server/posts/payload";

describe("parsePostScheduleInput", () => {
  const now = new Date("2026-11-16T12:00:00.000Z");

  it("allows empty schedule", () => {
    expect(parsePostScheduleInput("", now)).toEqual({ ok: true, value: null });
  });

  it("rejects past times", () => {
    const result = parsePostScheduleInput("2026-11-16T10:00", now);
    expect(result.ok).toBe(false);
  });

  it("accepts a near-future local datetime", () => {
    const result = parsePostScheduleInput("2026-11-17T15:30", now);
    expect(result.ok).toBe(true);
    if (result.ok && result.value) {
      expect(result.value.startsWith("2026-11-")).toBe(true);
    }
  });
});

describe("localPostPayloadSchema", () => {
  it("accepts scheduled ISO strings", () => {
    expect(
      localPostPayloadSchema.safeParse({
        summary: "Hello customers",
        callToActionUrl: null,
        topicType: "STANDARD",
        scheduledFor: "2026-11-20T10:00:00.000Z",
      }).success
    ).toBe(true);
  });

  it("keeps series metadata and rejects out-of-range positions", () => {
    const ok = localPostPayloadSchema.safeParse({
      summary: "Weekly tip",
      topicType: "STANDARD",
      seriesId: "s1",
      seriesIndex: 2,
      seriesTotal: 4,
    });
    expect(ok.success && ok.data.seriesIndex).toBe(2);
    expect(
      localPostPayloadSchema.safeParse({
        summary: "Weekly tip",
        seriesId: "s1",
        seriesIndex: 99,
        seriesTotal: 4,
      }).success
    ).toBe(false);
  });
});

describe("local post photo (imageUrl)", () => {
  const base = { summary: "New menu", topicType: "STANDARD" };

  it("keeps a public https photo URL and treats empty as none", () => {
    const withPhoto = localPostPayloadSchema.safeParse({
      ...base,
      imageUrl: "https://res.cloudinary.com/demo/image/upload/a.jpg",
    });
    expect(withPhoto.success && withPhoto.data.imageUrl).toBe(
      "https://res.cloudinary.com/demo/image/upload/a.jpg"
    );
    for (const empty of ["", null, undefined]) {
      const parsed = localPostPayloadSchema.safeParse({ ...base, imageUrl: empty });
      expect(parsed.success && parsed.data.imageUrl).toBeNull();
    }
  });

  it("rejects non-https, non-URL and oversized links", () => {
    for (const bad of [
      "http://example.com/a.jpg",
      "ftp://example.com/a.jpg",
      "javascript:alert(1)",
      "not a url",
      `https://example.com/${"a".repeat(2050)}`,
    ]) {
      expect(localPostPayloadSchema.safeParse({ ...base, imageUrl: bad }).success).toBe(false);
    }
  });
});
