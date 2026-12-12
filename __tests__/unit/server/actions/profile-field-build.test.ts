import { buildProfileFieldProposal, isInAppField } from "@/server/actions/profile-field-build";

const remote = {
  description: "Family salon since 2012.",
  websiteUri: "https://www.sharma.example/",
  primaryPhone: "+91 98765 43210",
  regularHours: {
    periods: [
      { openDay: "MONDAY" as const, closeDay: "MONDAY" as const, openTime: { hours: 9, minutes: 0 }, closeTime: { hours: 18, minutes: 0 } },
    ],
  },
  categories: { primary: null, additional: [] },
  serviceNames: [],
  predefinedServiceNames: [],
  canModifyServices: true as boolean | null,
  verification: "verified" as const,
  placeId: "ChIJ_test",
};

const hoursJson = (open: number, close: number) =>
  JSON.stringify({
    periods: [{ openDay: "MONDAY", closeDay: "MONDAY", openTime: { hours: open, minutes: 0 }, closeTime: { hours: close, minutes: 0 } }],
  });

describe("isInAppField", () => {
  it("accepts phone, website and hours only; name, address and anything else stay on Google", () => {
    for (const ok of ["phone", "website", "hours"]) expect(isInAppField(ok)).toBe(true);
    for (const no of ["name", "address", "description", "categories", "", null, undefined, 3]) expect(isInAppField(no)).toBe(false);
  });
});

describe("buildProfileFieldProposal", () => {
  it("proposes a new phone as E.164, with Google's own number as the current one", () => {
    const built = buildProfileFieldProposal("phone", "90000 11111", remote);
    expect(built).toMatchObject({
      ok: true,
      suggestion: { field: "phone", value: "+919000011111", current: "+91 98765 43210", severity: "HIGH" },
    });
  });

  it("adds a website Google lacks and says so", () => {
    const built = buildProfileFieldProposal("website", "mystore.in", { ...remote, websiteUri: null });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.suggestion.value).toBe("https://mystore.in/");
    expect(built.suggestion.current).toBeNull();
    expect(built.suggestion.detail).toContain("has no website");
  });

  it("proposes opening hours, showing Google's current hours as a readable summary", () => {
    const built = buildProfileFieldProposal("hours", hoursJson(10, 20), remote);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.suggestion.current).toBe("Mon 09:00–18:00");
    expect(JSON.parse(built.suggestion.value).periods[0].closeTime.hours).toBe(20);
  });

  it("refuses what Google already shows, so the owner never approves a no-op", () => {
    expect(buildProfileFieldProposal("phone", "+919876543210", remote)).toEqual({ ok: false, error: "Google already shows that phone number." });
    expect(buildProfileFieldProposal("website", "sharma.example", remote)).toEqual({ ok: false, error: "Google already shows that website." });
    expect(buildProfileFieldProposal("hours", hoursJson(9, 18), remote)).toEqual({ ok: false, error: "Google already shows that opening hours." });
  });

  it("refuses to replace Google hours that have a split shift: the editor would delete a period", () => {
    const split = {
      periods: [
        { openDay: "MONDAY" as const, closeDay: "MONDAY" as const, openTime: { hours: 9, minutes: 0 }, closeTime: { hours: 13, minutes: 0 } },
        { openDay: "MONDAY" as const, closeDay: "MONDAY" as const, openTime: { hours: 16, minutes: 0 }, closeTime: { hours: 21, minutes: 0 } },
      ],
    };
    const built = buildProfileFieldProposal("hours", hoursJson(10, 20), { ...remote, regularHours: split });
    expect(built).toMatchObject({ ok: false, error: expect.stringContaining("split shift") });
  });

  it("says what is wrong with an entry in plain words and proposes nothing", () => {
    expect(buildProfileFieldProposal("phone", "12", remote)).toMatchObject({ ok: false, error: expect.stringContaining("valid phone number") });
    expect(buildProfileFieldProposal("website", "hello", remote)).toMatchObject({ ok: false, error: expect.stringContaining("valid website") });
    expect(buildProfileFieldProposal("phone", "   ", remote)).toMatchObject({ ok: false });
    // The generic hours message tells people to re-run a check, which is no help for their own entry.
    expect(buildProfileFieldProposal("hours", "", remote)).toEqual({ ok: false, error: "Pick at least one day with an opening and a closing time." });
    expect(buildProfileFieldProposal("hours", "{}", remote)).toEqual({ ok: false, error: "Pick at least one day with an opening and a closing time." });
  });
});
