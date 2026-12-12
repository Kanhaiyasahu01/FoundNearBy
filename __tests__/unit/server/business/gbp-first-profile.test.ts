import type { GbpLocation } from "@/server/channels/gbp/types";
import type { BusinessSnapshot } from "@/server/business/access";
import { buildGoogleFirstProfile } from "@/server/business/gbp-first-profile";
import { isStarterComplete } from "@/server/business/progress";

function listing(overrides: Partial<GbpLocation> = {}): GbpLocation {
  return {
    resourceName: "locations/1",
    title: "  Sharma   Hair Studio ",
    primaryCategory: "Hair salon",
    address: { lines: ["12 MG Road", "Koregaon Park"], locality: "Pune", region: "MH", postalCode: "411001" },
    serviceAreaPlaces: [],
    primaryPhone: "+91 98765 43210",
    websiteUri: "https://sharma.example",
    description: "Family salon.",
    regularHours: null,
    serviceNames: ["Haircut", "hair cut ", "Hair spa", "Haircut"],
    ...overrides,
  } as unknown as GbpLocation;
}

describe("buildGoogleFirstProfile: the business, straight from Google, no review step", () => {
  it("copies what Google says, normalised, with services de-duplicated", () => {
    const profile = buildGoogleFirstProfile(listing());
    expect(profile).toMatchObject({
      name: "Sharma Hair Studio",
      category: "Hair salon",
      type: "STOREFRONT",
      city: "Pune",
      state: "MH",
      postalCode: "411001",
      address: "12 MG Road, Koregaon Park",
      phone: "+919876543210",
      website: "https://sharma.example",
      description: "Family salon.",
    });
    expect(profile.services).toEqual(["Haircut", "hair cut", "Hair spa"]);
  });

  it("keeps a description longer than the manual form allows and many long-named services", () => {
    const long = "d".repeat(900);
    const many = Array.from({ length: 60 }, (_, i) => `Service ${i}`);
    const profile = buildGoogleFirstProfile(listing({ description: long, serviceNames: [...many, "z".repeat(140)] }));
    expect(profile.description).toBe(long);
    expect(profile.services).toHaveLength(61);
  });

  it("invents nothing: a listing with no phone, website, description or services stays empty there", () => {
    const profile = buildGoogleFirstProfile(
      listing({ primaryPhone: null, websiteUri: null, description: null, serviceNames: [] })
    );
    expect(profile.phone).toBeUndefined();
    expect(profile.website).toBeUndefined();
    expect(profile.description).toBeUndefined();
    expect(profile.services).toEqual([]);
  });

  it("works for a service-area business that hides its address, with plain placeholders only where the database needs one", () => {
    const profile = buildGoogleFirstProfile(
      listing({ address: null, serviceAreaPlaces: ["Pune", "Mumbai"], title: "", primaryCategory: null })
    );
    expect(profile).toMatchObject({
      type: "SERVICE_AREA",
      city: "Pune",
      name: "My business",
      category: "Local business",
    });
    expect(profile.address).toBeUndefined();
  });

  it("is HYBRID when Google has both an address and a service area", () => {
    expect(buildGoogleFirstProfile(listing({ serviceAreaPlaces: ["Pune"] })).type).toBe("HYBRID");
  });
});

describe("isStarterComplete for a connected listing", () => {
  const base = (over: Partial<BusinessSnapshot>): BusinessSnapshot =>
    ({
      id: "b",
      name: "n",
      category: "c",
      type: "STOREFRONT",
      description: null,
      website: null,
      onboardingStatus: "STARTER_COMPLETE",
      services: [],
      location: {
        id: "l",
        city: "Pune",
        locality: null,
        state: null,
        postalCode: null,
        address: null,
        phone: null,
        whatsapp: null,
        email: null,
        regularHours: null,
        channels: [],
      },
      ...over,
    }) as unknown as BusinessSnapshot;

  const connected = [
    { channel: "GOOGLE_BUSINESS_PROFILE", status: "CONNECTED", url: null, externalId: "google:locations/1" },
  ];

  it("needs no hand-typed phone or service once Google is connected", () => {
    const business = base({});
    business.location = { ...business.location!, channels: connected } as never;
    expect(isStarterComplete(business)).toBe(true);
  });

  it("still needs a phone or WhatsApp and a service for a business that is not connected", () => {
    expect(isStarterComplete(base({}))).toBe(false);
    const manual = base({ services: [{ id: "s", name: "Haircut" }] });
    manual.location = { ...manual.location!, phone: "+919876543210" } as never;
    expect(isStarterComplete(manual)).toBe(true);
  });

  it("is never complete while the business is still a draft", () => {
    const draft = base({ onboardingStatus: "DRAFT" });
    draft.location = { ...draft.location!, channels: connected } as never;
    expect(isStarterComplete(draft)).toBe(false);
  });
});
