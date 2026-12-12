import { parseFieldValue, toLocationPatch } from "@/server/actions/payload";

describe("parseFieldValue", () => {
  it("normalises phone and website like the profile form", () => {
    expect(parseFieldValue("phone", "98765 43210")).toEqual({ ok: true, value: "+919876543210" });
    expect(parseFieldValue("website", "mysalon.in")).toEqual({
      ok: true,
      value: "https://mysalon.in/",
    });
  });

  it("rejects empty, malformed and oversized values with a message", () => {
    expect(parseFieldValue("phone", "123")).toMatchObject({ ok: false });
    expect(parseFieldValue("website", "not a url")).toMatchObject({ ok: false });
    expect(parseFieldValue("description", "   ")).toMatchObject({ ok: false });
    expect(parseFieldValue("description", "x".repeat(751))).toMatchObject({ ok: false });
    expect(parseFieldValue("description", "x".repeat(750))).toMatchObject({ ok: true });
  });
});

describe("toLocationPatch", () => {
  it("maps each field to exactly one provider-neutral patch key", () => {
    expect(toLocationPatch({ field: "description", value: "d" })).toEqual({ description: "d" });
    expect(toLocationPatch({ field: "website", value: "https://x.in/" })).toEqual({
      websiteUri: "https://x.in/",
    });
    expect(toLocationPatch({ field: "phone", value: "+911234567890" })).toEqual({
      primaryPhone: "+911234567890",
    });
    const hoursJson =
      '{"periods":[{"openDay":"MONDAY","closeDay":"MONDAY","openTime":{"hours":9,"minutes":0},"closeTime":{"hours":17,"minutes":0}}]}';
    expect(toLocationPatch({ field: "hours", value: hoursJson })).toEqual({
      regularHours: {
        periods: [
          {
            openDay: "MONDAY",
            closeDay: "MONDAY",
            openTime: { hours: 9, minutes: 0 },
            closeTime: { hours: 17, minutes: 0 },
          },
        ],
      },
    });
  });
});
