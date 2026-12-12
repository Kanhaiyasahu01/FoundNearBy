import type { BusinessSnapshot } from "@/server/business/access";
import { planBulkImport } from "@/server/business/gbp-bulk-plan";
import { buildImportDraft } from "@/server/business/gbp-import-draft";
import type { GbpLocation } from "@/server/channels/gbp/types";

function listing(n: number, overrides: Partial<GbpLocation> = {}): GbpLocation {
  return {
    resourceName: `locations/${n}`,
    accountName: "accounts/1",
    title: `Studio ${n}`,
    primaryCategory: "Hair salon",
    categories: { primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" }, additional: [] },
    address: {
      lines: [`${n} MG Road`],
      locality: "Pune",
      region: "Maharashtra",
      postalCode: "411001",
    },
    primaryPhone: "098765 43210",
    websiteUri: null,
    description: null,
    regularHours: null,
    serviceAreaPlaces: [],
    serviceNames: ["Haircut"],
      predefinedServiceNames: [],
      canModifyServices: null,
      unreviewedGoogleUpdates: [],
    verification: "verified",
    placeId: `place_${n}`,
    ...overrides,
  };
}

const none = new Set<string>();

describe("planBulkImport", () => {
  it("creates complete listings and holds back ones with gaps", () => {
    const complete = listing(1);
    const noPhone = listing(2, { primaryPhone: null });
    const noServices = listing(3, { serviceNames: [] });

    const plan = planBulkImport({
      selected: [complete, noPhone, noServices],
      ownLinked: none,
      linkedElsewhere: none,
      slots: 10,
    });

    expect(plan.ready.map((entry) => entry.location.resourceName)).toEqual([
      "locations/1",
    ]);
    expect(plan.needsDetails.map((l) => l.resourceName)).toEqual([
      "locations/2",
      "locations/3",
    ]);
  });

  it("skips listings already added here or linked to another account, and says which", () => {
    const plan = planBulkImport({
      selected: [listing(1), listing(2), listing(3)],
      ownLinked: new Set(["locations/1"]),
      linkedElsewhere: new Set(["locations/2"]),
      slots: 10,
    });

    expect(plan.ready.map((entry) => entry.location.resourceName)).toEqual([
      "locations/3",
    ]);
    expect(plan.alreadyAdded).toBe(1);
    expect(plan.linkedElsewhere).toBe(1);
  });

  it("never exceeds the workspace's remaining business slots", () => {
    const plan = planBulkImport({
      selected: [listing(1), listing(2), listing(3)],
      ownLinked: none,
      linkedElsewhere: none,
      slots: 2,
    });

    expect(plan.ready).toHaveLength(2);
    expect(plan.overLimit).toBe(1);
  });

  it("carries each listing's own values: three locations stay three distinct profiles", () => {
    const plan = planBulkImport({
      selected: [
        listing(1, { primaryPhone: "098765 43210" }),
        listing(2, { primaryPhone: "091234 56780", title: "Studio Two" }),
        listing(3, { primaryPhone: "090000 11111", serviceNames: ["Facial"] }),
      ],
      ownLinked: none,
      linkedElsewhere: none,
      slots: 10,
    });

    const phones = plan.ready.map((entry) => entry.profile.phone);
    expect(new Set(phones).size).toBe(3);
    expect(plan.ready[1].profile.name).toBe("Studio Two");
    expect(plan.ready[2].profile.services).toEqual(["Facial"]);
  });
});

describe("one business's saved facts never fill another listing's gaps", () => {
  const businessA: BusinessSnapshot = {
    id: "a",
    name: "Business A",
    category: "Dentist",
    type: "STOREFRONT",
    description: "A's own description",
    website: "https://a.example/",
    onboardingStatus: "STARTER_COMPLETE",
    location: {
      id: "la",
      city: "Mumbai",
      locality: null,
      state: null,
      postalCode: null,
      address: null,
      phone: "+919999900000",
      whatsapp: null,
      email: null,
      regularHours: null,
      channels: [],
    },
    services: [{ id: "s1", name: "Root canal" }],
  };
  const sparse = listing(9, {
    primaryPhone: null,
    serviceNames: [],
    description: null,
    websiteUri: null,
  });

  it("add mode (no existing business) leaves the gaps empty", () => {
    const { draft, missing } = buildImportDraft(sparse, null);

    expect(draft.phone).toBe("");
    expect(draft.website).toBe("");
    expect(draft.description).toBe("");
    expect(draft.services).toEqual([]);
    expect(missing).toEqual(expect.arrayContaining(["services", "contact"]));
  });

  it("is the existing relink behaviour that would leak, which is why add mode passes null", () => {
    const { draft } = buildImportDraft(sparse, businessA);

    expect(draft.phone).toBe("+919999900000");
    expect(draft.services).toEqual(["Root canal"]);
  });
});
