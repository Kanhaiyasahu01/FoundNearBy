import type { RemoteContact } from "@/server/actions/gbp-diff";
import {
  attributeChange,
  diffSnapshots,
  type SentByFoundNearBy,
} from "@/server/guard/diff";
import {
  buildSnapshot,
  GUARD_FIELDS,
  parseSnapshot,
} from "@/server/guard/snapshot";
import type { GbpLocation } from "@/server/channels/gbp/types";

function listing(overrides: Partial<GbpLocation> = {}): GbpLocation {
  return {
    resourceName: "locations/1",
    accountName: "accounts/1",
    title: "Sharma Hair Studio",
    primaryCategory: "Hair salon",
    categories: {
      primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" },
      additional: [{ id: "categories/gcid:beauty_salon", displayName: "Beauty salon" }],
    },
    address: {
      lines: ["12 MG Road"],
      locality: "Pune",
      region: "Maharashtra",
      postalCode: "411001",
    },
    primaryPhone: "098765 43210",
    websiteUri: "https://www.sharma.example/",
    description: "Family salon since 2012.",
    regularHours: {
      periods: [
        {
          openDay: "MONDAY",
          closeDay: "MONDAY",
          openTime: { hours: 9, minutes: 0 },
          closeTime: { hours: 18, minutes: 0 },
        },
      ],
    },
    serviceAreaPlaces: [],
    serviceNames: ["Haircut", "Hair spa"],
    predefinedServiceNames: [],
    canModifyServices: true,
    unreviewedGoogleUpdates: [],
    verification: "verified",
    placeId: "ChIJ_test",
    ...overrides,
  };
}

const changed = (a: GbpLocation, b: GbpLocation) =>
  diffSnapshots(buildSnapshot(a), buildSnapshot(b)).map((c) => c.field);

describe("diffSnapshots: formatting is not a change", () => {
  it("records nothing for an identical listing", () => {
    expect(changed(listing(), listing())).toEqual([]);
  });

  it("ignores Google reformatting a phone number", () => {
    expect(changed(listing(), listing({ primaryPhone: "+91 98765 43210" }))).toEqual([]);
    expect(changed(listing(), listing({ primaryPhone: "+919876543210" }))).toEqual([]);
  });

  it("ignores www, scheme and a trailing slash on a website", () => {
    expect(changed(listing(), listing({ websiteUri: "http://sharma.example" }))).toEqual([]);
    expect(changed(listing(), listing({ websiteUri: "sharma.example/" }))).toEqual([]);
  });

  it("ignores extra spaces in the name, description and address", () => {
    expect(
      changed(
        listing(),
        listing({
          title: "  Sharma   Hair Studio ",
          description: "Family  salon since   2012. ",
          address: {
            lines: ["12  MG Road,"],
            locality: "Pune ",
            region: "Maharashtra",
            postalCode: "411001",
          },
        })
      )
    ).toEqual([]);
  });

  it("ignores the order of categories and services, and the case of service names", () => {
    expect(
      changed(
        listing({
          categories: {
            primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" },
            additional: [
              { id: "categories/gcid:b", displayName: "B" },
              { id: "categories/gcid:a", displayName: "A" },
            ],
          },
        }),
        listing({
          categories: {
            primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" },
            additional: [
              { id: "categories/gcid:a", displayName: "A" },
              { id: "categories/gcid:b", displayName: "B" },
            ],
          },
          serviceNames: ["hair SPA", "haircut"],
        })
      )
    ).toEqual([]);
  });
});

describe("diffSnapshots: real changes", () => {
  it("notices each watched field changing, in a fixed order", () => {
    const next = listing({
      title: "Sharma Salon & Spa",
      address: { lines: ["99 FC Road"], locality: "Pune", region: "Maharashtra", postalCode: "411004" },
      primaryPhone: "+91 70000 00000",
      websiteUri: "https://other.example",
      description: "Something else entirely.",
      regularHours: null,
      categories: {
        primary: { id: "categories/gcid:spa", displayName: "Spa" },
        additional: [],
      },
      serviceNames: ["Haircut"],
    });
    expect(changed(listing(), next)).toEqual([...GUARD_FIELDS]);
  });

  it("carries owner-readable before and after values", () => {
    const [change] = diffSnapshots(
      buildSnapshot(listing()),
      buildSnapshot(listing({ primaryPhone: "+91 70000 00000" }))
    );
    expect(change).toMatchObject({
      field: "phone",
      before: "098765 43210",
      after: "+91 70000 00000",
    });
  });

  it("notices a field being emptied or filled", () => {
    const [emptied] = diffSnapshots(
      buildSnapshot(listing()),
      buildSnapshot(listing({ websiteUri: null }))
    );
    expect(emptied).toMatchObject({ field: "website", after: null });
    const [filled] = diffSnapshots(
      buildSnapshot(listing({ websiteUri: null })),
      buildSnapshot(listing())
    );
    expect(filled).toMatchObject({ field: "website", before: null });
  });

  it("notices an added or removed category and service", () => {
    expect(
      changed(
        listing(),
        listing({
          categories: {
            primary: { id: "categories/gcid:hair_salon", displayName: "Hair salon" },
            additional: [],
          },
        })
      )
    ).toEqual(["categories"]);
    expect(changed(listing(), listing({ serviceNames: ["Haircut", "Hair spa", "Facial"] }))).toEqual([
      "services",
    ]);
  });
});

describe("parseSnapshot", () => {
  it("reads back what buildSnapshot made", () => {
    const snapshot = buildSnapshot(listing());
    expect(parseSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
  });

  it("returns null for an older or partial shape, so a fresh baseline starts instead of a flood", () => {
    expect(parseSnapshot({ title: { key: "x", display: "x" } })).toBeNull();
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot("nope")).toBeNull();
  });
});

describe("attributeChange", () => {
  const remote: RemoteContact = {
    description: "Family salon since 2012.",
    websiteUri: "https://www.sharma.example/",
    primaryPhone: "+91 70000 00000",
    regularHours: null,
    categories: { primary: null, additional: [] },
    serviceNames: [],
    predefinedServiceNames: [],
    canModifyServices: true,
    unreviewedGoogleUpdates: [],
    verification: "verified",
    placeId: null,
  };
  const sent: SentByFoundNearBy[] = [{ field: "phone", value: "+917000000000" }];

  it("says FOUNDNEARBY only when one of our sent actions explains the value Google shows now", () => {
    expect(attributeChange("phone", remote, sent)).toBe("FOUNDNEARBY");
  });

  it("says OUTSIDE when what we sent is not what Google shows (it was changed again)", () => {
    expect(attributeChange("phone", { ...remote, primaryPhone: "+91 91111 11111" }, sent)).toBe(
      "OUTSIDE"
    );
  });

  it("says OUTSIDE for a field we did not send, and always for name and address", () => {
    expect(attributeChange("website", remote, sent)).toBe("OUTSIDE");
    expect(attributeChange("title", remote, sent)).toBe("OUTSIDE");
    expect(attributeChange("address", remote, [{ field: "phone", value: "x" }])).toBe("OUTSIDE");
    expect(attributeChange("phone", remote, [])).toBe("OUTSIDE");
  });
});
