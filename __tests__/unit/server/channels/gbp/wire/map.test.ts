import { buildSnapshot } from "@/server/guard/snapshot";
import { toGbpLocation } from "@/server/channels/gbp/wire/map";

describe("toGbpLocation", () => {
  it("maps a full storefront location to domain fields", () => {
    const location = toGbpLocation("accounts/1", {
      name: "locations/42",
      title: " Sharma Hair Studio ",
      storefrontAddress: {
        addressLines: ["12 MG Road", " Koregaon Park "],
        locality: "Pune",
        administrativeArea: "MH",
        postalCode: "411001",
      },
      phoneNumbers: { primaryPhone: "098765 43210" },
      websiteUri: "https://sharma.example",
      categories: {
        primaryCategory: { name: "categories/gcid:hair_salon", displayName: "Hair salon" },
        additionalCategories: [
          { name: "categories/gcid:beauty_salon", displayName: "Beauty salon" },
          { name: "categories/gcid:beauty_salon", displayName: "Beauty salon" },
          { displayName: "No id so it cannot be written back" },
        ],
      },
      profile: { description: "Cuts and colour" },
      serviceItems: [
        { freeFormServiceItem: { label: { displayName: "Haircut" } } },
        { freeFormServiceItem: { label: { displayName: "haircut" } } },
        { freeFormServiceItem: { label: { displayName: "Facial" } } },
        {},
      ],
      metadata: { hasVoiceOfMerchant: true, placeId: "ChIJ_test_42" },
    });

    expect(location).toEqual({
      resourceName: "locations/42",
      accountName: "accounts/1",
      title: "Sharma Hair Studio",
      regularHours: null,
      primaryCategory: "Hair salon",
      categories: {
        primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" },
        additional: [{ id: "categories/gcid:beauty_salon", displayName: "Beauty salon" }],
      },
      address: {
        lines: ["12 MG Road", "Koregaon Park"],
        locality: "Pune",
        region: "MH",
        postalCode: "411001",
      },
      primaryPhone: "098765 43210",
      websiteUri: "https://sharma.example",
      description: "Cuts and colour",
      serviceAreaPlaces: [],
      serviceNames: ["Haircut", "Facial"],
      predefinedServiceNames: [],
      canModifyServices: null,
      verification: "verified",
      placeId: "ChIJ_test_42",
      unreviewedGoogleUpdates: [],
      googleAddedServiceNames: [],
    });
  });

  it("returns null address and unknown verification when Google omits them", () => {
    const location = toGbpLocation("accounts/1", {
      name: "locations/7",
      title: "Quick Plumber",
      serviceArea: {
        places: { placeInfos: [{ placeName: "Pune" }, { placeName: "Pimpri" }] },
      },
    });

    expect(location.address).toBeNull();
    expect(location.serviceAreaPlaces).toEqual(["Pune", "Pimpri"]);
    expect(location.verification).toBe("unknown");
    expect(location.primaryPhone).toBeNull();
    expect(location.placeId).toBeNull();
  });

  it("reads a metadata block WITHOUT hasVoiceOfMerchant as unverified (Google omits a false boolean)", () => {
    // What real Google sends for an unverified listing: the block is there (it carries the
    // place id) but the false field is left out. Found on the real account, 2026-11-20.
    const unverified = toGbpLocation("accounts/1", {
      name: "locations/9",
      metadata: { placeId: "ChIJ_real_place" },
    });
    expect(unverified.verification).toBe("unverified");
    expect(unverified.placeId).toBe("ChIJ_real_place");

    // A verified listing sends the field as true; no block at all is still unknown.
    expect(
      toGbpLocation("accounts/1", { name: "locations/10", metadata: { hasVoiceOfMerchant: true } }).verification
    ).toBe("verified");
    expect(toGbpLocation("accounts/1", { name: "locations/11" }).verification).toBe("unknown");
  });

  it("reports unverified only when Google says so", () => {
    const location = toGbpLocation("accounts/1", {
      name: "locations/8",
      metadata: { hasVoiceOfMerchant: false },
    });
    expect(location.verification).toBe("unverified");
    expect(location.title).toBe("Untitled location");
  });
});

describe("toGbpLocation: opening hours as Google really sends them", () => {
  type Time = string | { hours?: number; minutes?: number };
  const day = (name: string, open: Time, close: Time) => ({ openDay: name, openTime: open, closeDay: name, closeTime: close });

  it("reads a listing open 24 hours: midnight is {} and the end of the day is hours 24 (found on the real Sunrise Medical listing)", () => {
    const days = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
    const location = toGbpLocation("accounts/1", {
      name: "locations/24h",
      regularHours: { periods: days.map((d) => day(d, {}, { hours: 24 })) },
    });
    expect(location.regularHours?.periods).toHaveLength(7);
    expect(location.regularHours?.periods[0]).toEqual({
      openDay: "SUNDAY",
      closeDay: "SUNDAY",
      openTime: { hours: 0, minutes: 0 },
      closeTime: { hours: 24, minutes: 0 },
    });
  });

  it("still reads ordinary hours, and an opening time of 9 with minutes omitted", () => {
    const location = toGbpLocation("accounts/1", {
      name: "locations/9",
      regularHours: { periods: [day("MONDAY", { hours: 9 }, { hours: 21, minutes: 30 })] },
    });
    expect(location.regularHours?.periods[0]).toMatchObject({
      openTime: { hours: 9, minutes: 0 },
      closeTime: { hours: 21, minutes: 30 },
    });
  });

  it("accepts 24:00 only as a closing time, never as an opening time or with minutes", () => {
    const hours = (open: Time, close: Time) =>
      toGbpLocation("accounts/1", { name: "locations/x", regularHours: { periods: [day("MONDAY", open, close)] } }).regularHours;
    expect(hours({ hours: 24 }, { hours: 24 })).toBeNull();
    expect(hours({}, { hours: 24, minutes: 30 })).toBeNull();
    expect(hours({}, { hours: 25 })).toBeNull();
    expect(hours("00:00", "24:00")?.periods).toHaveLength(1);
  });

  describe("coordinates, language and country (read-only extras)", () => {
    it("carries them when Google returns them", () => {
      const location = toGbpLocation("accounts/1", {
        name: "locations/42",
        title: "Sunrise Medical Store",
        storefrontAddress: { addressLines: ["Main Road"], locality: "Bilaspur", regionCode: "IN" },
        latlng: { latitude: 22.285, longitude: 82.079 },
        languageCode: "en-GB",
      });
      expect(location.latlng).toEqual({ lat: 22.285, lng: 82.079 });
      expect(location.languageCode).toBe("en-GB");
      expect(location.regionCode).toBe("IN");
    });

    it("leaves the fields out entirely, not null, when Google does not return them, so nothing that compares listings changes", () => {
      const location = toGbpLocation("accounts/1", { name: "locations/42", title: "No extras", storefrontAddress: { locality: "Pune" } });
      expect("latlng" in location).toBe(false);
      expect("languageCode" in location).toBe(false);
      expect("regionCode" in location).toBe(false);
    });

    it("ignores blank values rather than keeping them", () => {
      const location = toGbpLocation("accounts/1", { name: "locations/42", languageCode: "  ", storefrontAddress: { locality: "Pune", regionCode: " " } });
      expect("languageCode" in location).toBe(false);
      expect("regionCode" in location).toBe(false);
    });

    it("does not change what the profile change guard watches", () => {
      const base = { name: "locations/42", title: "Same", storefrontAddress: { addressLines: ["1 Road"], locality: "Pune" } };
      const without = buildSnapshot(toGbpLocation("accounts/1", base));
      const withExtras = buildSnapshot(
        toGbpLocation("accounts/1", { ...base, latlng: { latitude: 1, longitude: 2 }, languageCode: "en", storefrontAddress: { ...base.storefrontAddress, regionCode: "IN" } }),
      );
      expect(withExtras).toEqual(without);
    });
  });
});
