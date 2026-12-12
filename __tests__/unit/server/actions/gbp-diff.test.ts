import { detectGbpSuggestions, remoteMatches } from "@/server/actions/gbp-diff";

const remote = {
  description: "Family salon since 2012.",
  websiteUri: "https://www.sharma.example/",
  primaryPhone: "+91 98765 43210",
  regularHours: null,
  categories: {
    primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" },
    additional: [{ id: "categories/gcid:beauty_salon", displayName: "Beauty salon" }],
  },
  serviceNames: ["Haircut", "Hair spa"],
  predefinedServiceNames: ["Braiding"],
  canModifyServices: true as boolean | null,
  verification: "verified" as const,
  placeId: "ChIJ_test",
};

describe("remoteMatches", () => {
  it("ignores formatting-only differences so owners never approve a no-op", () => {
    expect(remoteMatches("website", "https://sharma.example", remote)).toBe(true);
    expect(remoteMatches("phone", "+919876543210", remote)).toBe(true);
    expect(remoteMatches("description", "Family  salon since 2012. ", remote)).toBe(true);
  });

  it("reports a real difference and an empty remote field", () => {
    expect(remoteMatches("phone", "+919000000000", remote)).toBe(false);
    expect(remoteMatches("website", "https://other.example", remote)).toBe(false);
    expect(remoteMatches("description", "x", { ...remote, description: null })).toBe(false);
  });
});

describe("detectGbpSuggestions", () => {
  const canonical = {
    description: "Family salon since 2012.",
    website: "https://sharma.example/",
    phone: "+919876543210",
    regularHours: null,
    services: [] as { name: string; description: string | null }[],
  };

  it("proposes nothing when Google already matches", () => {
    expect(detectGbpSuggestions(canonical, remote)).toEqual([]);
  });

  it("proposes making Google match the profile, most important first", () => {
    const result = detectGbpSuggestions(
      { ...canonical, phone: "+919000000000", description: "New text" },
      remote
    );
    expect(result.map((s) => s.field)).toEqual(["phone", "description"]);
    expect(result[0]).toMatchObject({
      value: "+919000000000",
      current: "+91 98765 43210",
      severity: "HIGH",
    });
  });

  it("fills a field Google leaves empty, with wording that says it is missing", () => {
    const [suggestion] = detectGbpSuggestions(canonical, { ...remote, websiteUri: null });
    expect(suggestion).toMatchObject({ field: "website", current: null });
    expect(suggestion.detail).toContain("no website");
  });

  it("never blanks Google or sends an invalid value for a field the profile lacks", () => {
    expect(
      detectGbpSuggestions(
        { description: null, website: null, phone: null, regularHours: null, services: [] },
        remote
      )
    ).toEqual([]);
    expect(
      detectGbpSuggestions({ ...canonical, phone: "12", description: "x".repeat(800) }, remote)
    ).toEqual([]);
  });

  it("proposes opening hours when the profile has them and Google differs", () => {
    const hours = {
      periods: [
        {
          openDay: "MONDAY" as const,
          closeDay: "MONDAY" as const,
          openTime: { hours: 9, minutes: 0 },
          closeTime: { hours: 17, minutes: 0 },
        },
      ],
    };
    const [suggestion] = detectGbpSuggestions(
      { ...canonical, regularHours: hours },
      remote
    );
    expect(suggestion).toMatchObject({ field: "hours", current: null });
  });
});

describe("categories", () => {
  const value = (primary: string, additional: string[]) =>
    JSON.stringify({
      primary: { id: primary, name: "x" },
      additional: additional.map((id) => ({ id, name: "y" })),
    });

  it("matches the same primary and the same set of additional categories, in any order", () => {
    expect(
      remoteMatches(
        "categories",
        value("categories/gcid:hair_salon", ["categories/gcid:beauty_salon"]),
        remote
      )
    ).toBe(true);
  });

  it("does not match when an additional category is added or the primary differs", () => {
    expect(
      remoteMatches(
        "categories",
        value("categories/gcid:hair_salon", ["categories/gcid:beauty_salon", "categories/gcid:spa"]),
        remote
      )
    ).toBe(false);
    expect(
      remoteMatches("categories", value("categories/gcid:spa", ["categories/gcid:beauty_salon"]), remote)
    ).toBe(false);
    expect(remoteMatches("categories", "not json", remote)).toBe(false);
  });

  it("is never proposed by detection, so it cannot fight the owner's own edits", () => {
    const suggestions = detectGbpSuggestions(
      { description: null, website: null, phone: null, regularHours: null, services: [] },
      { ...remote, categories: { primary: null, additional: [] } }
    );
    expect(suggestions.map((s) => s.field)).not.toContain("categories");
  });
});

describe("services", () => {
  const owner = (...names: string[]) => ({
    description: null,
    website: null,
    phone: null,
    regularHours: null,
    services: names.map((name) => ({ name, description: null as string | null })),
  });
  const value = (...names: string[]) => JSON.stringify({ add: names.map((name) => ({ name })) });

  it("proposes only the services missing on Google, as ONE add-only action", () => {
    const result = detectGbpSuggestions(owner("Haircut", "Beard trim", "Facial"), remote);
    expect(result).toHaveLength(1);
    expect(result[0].field).toBe("services");
    expect(JSON.parse(result[0].value)).toEqual({
      add: [{ name: "Beard trim" }, { name: "Facial" }],
    });
    // What Google had (sorted, so the same list always reads the same), so a
    // later difference gets its own action.
    expect(JSON.parse(result[0].current ?? "")).toEqual({ names: ["Hair spa", "Haircut"] });
  });

  it("ignores case and spacing, and treats a predefined service as already there", () => {
    expect(detectGbpSuggestions(owner("haircut", "  HAIR   spa ", "braiding"), remote)).toEqual([]);
  });

  it("carries the owner's description for a service", () => {
    const [suggestion] = detectGbpSuggestions(
      {
        ...owner(),
        services: [{ name: "Facial", description: "Deep-cleansing facial." }],
      },
      remote
    );
    expect(JSON.parse(suggestion.value).add[0]).toEqual({
      name: "Facial",
      description: "Deep-cleansing facial.",
    });
  });

  it("proposes nothing when Google says the listing cannot edit services, or it has no main category", () => {
    expect(
      detectGbpSuggestions(owner("Facial"), { ...remote, canModifyServices: false })
    ).toEqual([]);
    expect(
      detectGbpSuggestions(owner("Facial"), {
        ...remote,
        categories: { primary: null, additional: [] },
      })
    ).toEqual([]);
  });

  it("proposes no services while Google has service updates the owner has not reviewed", () => {
    expect(
      detectGbpSuggestions(owner("Facial"), { ...remote, unreviewedGoogleUpdates: ["serviceItems"] })
    ).toEqual([]);
    // Other unreviewed fields do not stop the services suggestion.
    expect(
      detectGbpSuggestions(owner("Facial"), { ...remote, unreviewedGoogleUpdates: ["title"] })
    ).toHaveLength(1);
  });

  it("does not propose a service Google already publishes (it is in the remote names)", () => {
    expect(
      detectGbpSuggestions(owner("Home delivery"), {
        ...remote,
        serviceNames: [...remote.serviceNames, "Home delivery"],
      })
    ).toEqual([]);
  });

  it("never proposes removing a service that exists only on Google", () => {
    expect(detectGbpSuggestions(owner("Haircut"), remote)).toEqual([]);
  });

  it("proposes at most 30 services at a time", () => {
    const many = Array.from({ length: 45 }, (_, i) => `Service ${i}`);
    const [suggestion] = detectGbpSuggestions(owner(...many), remote);
    expect(JSON.parse(suggestion.value).add).toHaveLength(30);
  });

  it("counts as done once every proposed service is on the listing", () => {
    expect(remoteMatches("services", value("Haircut", "hair SPA"), remote)).toBe(true);
    expect(remoteMatches("services", value("Facial"), remote)).toBe(false);
    expect(remoteMatches("services", "not json", remote)).toBe(false);
  });
});
