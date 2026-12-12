import type { BusinessSnapshot } from "@/server/business/access";
import { buildImportDraft } from "@/server/business/gbp-import-draft";
import type { GbpLocation } from "@/server/channels/gbp/types";

const FULL: GbpLocation = {
  resourceName: "locations/1",
  accountName: "accounts/1",
  title: "Sharma Hair Studio",
  primaryCategory: "Hair salon",
    categories: { primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" }, additional: [] },
  address: {
    lines: ["12 MG Road", "Koregaon Park"],
    locality: "Pune",
    region: "Maharashtra",
    postalCode: "411001",
  },
  primaryPhone: "098765 43210",
  websiteUri: "sharma.example",
  description: "Cuts and colour.",
  regularHours: null,
  serviceAreaPlaces: [],
  serviceNames: ["Haircut", "Facial"],
      predefinedServiceNames: [],
      canModifyServices: null,
      unreviewedGoogleUpdates: [],
  verification: "verified",
  placeId: "ChIJ_test_salon_1",
};

function existing(overrides: Partial<BusinessSnapshot> = {}): BusinessSnapshot {
  return {
    id: "b1",
    name: "Old name",
    category: "Salon & Beauty Parlour",
    type: "STOREFRONT",
    description: "My own words",
    website: "https://old.example/",
    onboardingStatus: "DRAFT",
    location: {
      id: "l1",
      city: "Mumbai",
      locality: "Andheri",
      state: null,
      postalCode: null,
      address: null,
      phone: null,
      whatsapp: "+919999900000",
      email: "me@old.example",
      regularHours: null,
      channels: [],
    },
    services: [{ id: "s1", name: "Bridal makeup" }],
    ...overrides,
  };
}

describe("buildImportDraft", () => {
  it("maps a complete location and normalises phone and website", () => {
    const { draft, imported, missing } = buildImportDraft(FULL, null);

    expect(draft).toMatchObject({
      name: "Sharma Hair Studio",
      category: "Hair salon",
      type: "STOREFRONT",
      city: "Pune",
      address: "12 MG Road, Koregaon Park",
      state: "Maharashtra",
      postalCode: "411001",
      phone: "+919876543210",
      website: "https://sharma.example/",
      description: "Cuts and colour.",
      services: ["Haircut", "Facial"],
    });
    expect(missing).toEqual([]);
    expect(imported.has("phone")).toBe(true);
    expect(imported.has("services")).toBe(true);
  });

  it("asks only for what Google did not provide", () => {
    const sparse: GbpLocation = {
      ...FULL,
      primaryPhone: null,
      serviceNames: [],
      primaryCategory: null,
    };
    const { missing } = buildImportDraft(sparse, null);
    expect(missing).toEqual(["category", "services", "contact"]);
  });

  it("never guesses a phone it cannot normalise", () => {
    const landline: GbpLocation = { ...FULL, primaryPhone: "020 1234 5678" };
    const { draft, missing } = buildImportDraft(landline, null);
    expect(draft.phone).toBe("");
    expect(missing).toContain("contact");
  });

  it("derives business type from address and service area", () => {
    const serviceOnly: GbpLocation = {
      ...FULL,
      address: null,
      serviceAreaPlaces: ["Pune"],
    };
    expect(buildImportDraft(serviceOnly, null).draft.type).toBe("SERVICE_AREA");
    expect(
      buildImportDraft({ ...FULL, serviceAreaPlaces: ["Pune"] }, null).draft.type
    ).toBe("HYBRID");

    const neither: GbpLocation = { ...FULL, address: null };
    const result = buildImportDraft(neither, null);
    expect(result.draft.type).toBeNull();
    expect(result.missing).toContain("type");
    // Falls back to the city the owner already saved when Google has none.
    expect(result.missing).toContain("city");
  });

  it("keeps facts the owner already saved where Google has nothing", () => {
    const sparse: GbpLocation = {
      ...FULL,
      description: null,
      websiteUri: null,
      serviceNames: [],
      address: null,
      serviceAreaPlaces: [],
    };
    const { draft, missing } = buildImportDraft(sparse, existing());

    expect(draft.description).toBe("My own words");
    expect(draft.website).toBe("https://old.example/");
    expect(draft.whatsapp).toBe("+919999900000");
    expect(draft.city).toBe("Mumbai");
    expect(draft.type).toBe("STOREFRONT");
    expect(draft.services).toEqual(["Bridal makeup"]);
    // Google's title still wins for the name.
    expect(draft.name).toBe("Sharma Hair Studio");
    expect(missing).toEqual([]);
  });
});
