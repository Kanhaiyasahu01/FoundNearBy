import { DRIP_CATEGORIES, DRIP_MAX_PHOTOS, normalizeTag, parseDripForm, planPhotoDrip } from "@/server/media/drip-model";

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

describe("planPhotoDrip: a steady drip, not a flood", () => {
  // Tue 24 Nov 2026, 05:00 UTC = 10:30 in Kolkata.
  const now = new Date("2026-11-24T05:00:00.000Z");

  it("starts tomorrow at the posting hour when today's hour has passed, then one every 3 days", () => {
    const slots = planPhotoDrip({ count: 3, pace: "every3days", now, hour: 10, timeZone: "Asia/Kolkata" });
    expect(slots.map((d) => d.toISOString())).toEqual(["2026-11-25T04:30:00.000Z", "2026-11-28T04:30:00.000Z", "2026-12-01T04:30:00.000Z"]);
  });

  it("starts today when the hour is still at least an hour away, and supports daily and weekly", () => {
    const early = new Date("2026-11-24T01:00:00.000Z"); // 06:30 Kolkata
    expect(planPhotoDrip({ count: 2, pace: "daily", now: early, hour: 10, timeZone: "Asia/Kolkata" }).map((d) => d.toISOString())).toEqual([
      "2026-11-24T04:30:00.000Z",
      "2026-11-25T04:30:00.000Z",
    ]);
    expect(planPhotoDrip({ count: 2, pace: "weekly", now: early, hour: 10, timeZone: "Asia/Kolkata" })[1].toISOString()).toBe("2026-12-01T04:30:00.000Z");
  });

  it("keeps the local hour across a daylight-saving change", () => {
    const slots = planPhotoDrip({ count: 2, pace: "weekly", now: new Date("2026-10-28T12:00:00.000Z"), hour: 10, timeZone: "America/New_York" });
    // It is 08:00 in New York, so the first photo goes at 10:00 today. 10:00 New York is 14:00 UTC
    // before the clocks change (1 Nov) and 15:00 UTC after, and the local hour stays 10:00.
    expect(slots.map((d) => d.toISOString())).toEqual(["2026-10-28T14:00:00.000Z", "2026-11-04T15:00:00.000Z"]);
  });
});

describe("parseDripForm: only what the screen offered", () => {
  const ok = (n: number): [string, string][] =>
    Array.from({ length: n }, (_, i): [string, string][] => [
      ["url", `https://res.example.com/p${i}.jpg`],
      ["category", "EXTERIOR"],
    ]).flat();

  it("reads photos with their categories and the pace", () => {
    const parsed = parseDripForm(form([...ok(2), ["pace", "daily"]]));
    expect(parsed).toEqual({
      ok: true,
      pace: "daily",
      photos: [
        { url: "https://res.example.com/p0.jpg", category: "EXTERIOR", tag: null, caption: null },
        { url: "https://res.example.com/p1.jpg", category: "EXTERIOR", tag: null, caption: null },
      ],
    });
  });

  it("refuses a cover or profile photo in a drip, a link that is not https, a repeated photo, an unknown pace or too many photos", () => {
    expect(parseDripForm(form([["url", "https://x.example/a.jpg"], ["category", "COVER"], ["pace", "daily"]])).ok).toBe(false);
    expect(parseDripForm(form([["url", "http://x.example/a.jpg"], ["category", "EXTERIOR"], ["pace", "daily"]])).ok).toBe(false);
    expect(parseDripForm(form([["url", "https://x.example/a.jpg"], ["category", "EXTERIOR"], ["url", "https://x.example/a.jpg"], ["category", "EXTERIOR"], ["pace", "daily"]])).ok).toBe(false);
    expect(parseDripForm(form([...ok(1), ["pace", "hourly"]])).ok).toBe(false);
    expect(parseDripForm(form([...ok(DRIP_MAX_PHOTOS + 1), ["pace", "daily"]])).ok).toBe(false);
    expect(parseDripForm(form([["pace", "daily"]])).ok).toBe(false);
  });

  it("reads each photo's private tag and public caption, tidied", () => {
    const parsed = parseDripForm(
      form([
        ["url", "https://res.example.com/a.jpg"],
        ["category", "PRODUCT"],
        ["tag", "  Diwali   Offer!! "],
        ["caption", "  Fresh   sweets for Diwali "],
        ["url", "https://res.example.com/b.jpg"],
        ["category", "TEAMS"],
        ["tag", ""],
        ["caption", ""],
        ["pace", "daily"],
      ])
    );
    expect(parsed.ok && parsed.photos).toEqual([
      { url: "https://res.example.com/a.jpg", category: "PRODUCT", tag: "diwali offer", caption: "Fresh sweets for Diwali" },
      { url: "https://res.example.com/b.jpg", category: "TEAMS", tag: null, caption: null },
    ]);
  });

  it("normalizeTag keeps letters, numbers, spaces and hyphens only, and at most 30 characters", () => {
    expect(normalizeTag("  Diwali!! Sale-2026 ")).toBe("diwali sale-2026");
    expect(normalizeTag("!!!")).toBeNull();
    expect(normalizeTag("दिवाली ऑफर")).toBe("दिवाली ऑफर");
    expect(normalizeTag("x".repeat(60))?.length).toBe(30);
  });

  it("accepts 'as soon as I approve' as a pace (no times are planned for it)", () => {
    const parsed = parseDripForm(form([...ok(1), ["pace", "now"]]));
    expect(parsed.ok && parsed.pace).toBe("now");
  });

  it("offers every category except the one-per-listing ones", () => {
    expect(DRIP_CATEGORIES).not.toContain("COVER");
    expect(DRIP_CATEGORIES).not.toContain("PROFILE");
    expect(DRIP_CATEGORIES).toContain("EXTERIOR");
  });
});
