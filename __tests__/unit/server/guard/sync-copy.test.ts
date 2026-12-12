import type { GbpLocation } from "@/server/channels/gbp/types";
import { planCopySync, type CopyState } from "@/server/guard/sync-copy";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/lib/prisma", () => ({ prisma: {} }));

const copy: CopyState = {
  name: "Sharma Hair Studio",
  description: "Family salon in Pune.",
  website: "https://old.example",
  phone: "+919876543210",
  services: [{ name: "Haircut" }, { name: "Hair spa" }],
};

function listing(overrides: Partial<GbpLocation> = {}): GbpLocation {
  return {
    resourceName: "locations/1",
    title: "Sharma Hair Studio",
    address: {
      lines: ["12 MG Road"],
      locality: "Pune",
      region: "MH",
      postalCode: "411001",
    },
    primaryPhone: "+91 98765 43210",
    websiteUri: "https://old.example",
    description: "Family salon in Pune.",
    regularHours: null,
    categories: { primary: null, additional: [] },
    serviceNames: ["Haircut", "Hair spa"],
    ...overrides,
  } as unknown as GbpLocation;
}

describe("planCopySync: Google leads, the copy follows (ADR 0031)", () => {
  it("copies what Google shows now, including a description longer than the profile form allows", () => {
    const long = "x".repeat(700);
    const plan = planCopySync(
      copy,
      listing({ description: long, websiteUri: "https://new.example/", title: "Sharma Studio" }),
      []
    );
    expect(plan.business).toEqual({
      name: "Sharma Studio",
      description: long,
      website: "https://new.example/",
    });
  });

  it("mirrors a description or website Google no longer has, but never blanks the name", () => {
    const plan = planCopySync(copy, listing({ description: null, websiteUri: null, title: "  " }), []);
    expect(plan.business).toEqual({ description: null, website: null });
  });

  it("writes nothing when the copy already matches Google", () => {
    const plan = planCopySync(copy, listing(), []);
    expect(plan.business).toEqual({});
    expect(plan.location.phone).toBeUndefined();
    expect(plan.addServices).toEqual([]);
    expect(plan.deleteServices).toEqual([]);
  });

  it("normalises Google's formatted phone, and never blanks the phone the entry gate needs", () => {
    expect(planCopySync({ ...copy, phone: "+919000000000" }, listing(), []).location.phone).toBe("+919876543210");
    expect(planCopySync(copy, listing({ primaryPhone: null }), []).location.phone).toBeUndefined();
    expect(planCopySync(copy, listing({ primaryPhone: "not a phone" }), []).location.phone).toBeUndefined();
  });

  it("copies the address only when Google returns one, and never blanks the city", () => {
    const withAddress = planCopySync(copy, listing(), []);
    expect(withAddress.location).toMatchObject({
      address: "12 MG Road",
      city: "Pune",
      state: "MH",
      postalCode: "411001",
    });
    // A service-area business hides its address on Google.
    const hidden = planCopySync(copy, listing({ address: null }), []);
    expect(hidden.location.address).toBeUndefined();
    expect(hidden.location.city).toBeUndefined();
    const noLocality = planCopySync(
      copy,
      listing({ address: { lines: [], locality: null, region: null, postalCode: null } as never }),
      []
    );
    expect(noLocality.location.city).toBeUndefined();
  });

  it("never touches the owner's category label: the healthcare and legal packs are chosen from it", () => {
    const plan = planCopySync(copy, listing(), []);
    expect(Object.keys(plan.business)).not.toContain("category");
    expect(Object.keys(plan.location)).not.toContain("category");
  });

  it("copies the hours, or says Google shows none", () => {
    const hours = { periods: [{ openDay: "MONDAY", openTime: "09:00", closeDay: "MONDAY", closeTime: "18:00" }] };
    expect(planCopySync(copy, listing({ regularHours: hours as never }), []).location.regularHours).toEqual(hours);
    expect(planCopySync(copy, listing({ regularHours: null }), []).location.regularHours).toBeNull();
  });
});

describe("planCopySync: services", () => {
  const removed = (names: string[], after: string[]) => [
    { field: "services" as const, beforeData: names, afterData: after },
  ];

  it("adds a service Google has and the copy lacks, ignoring case and spacing, and skips over-long names", () => {
    const plan = planCopySync(
      copy,
      listing({ serviceNames: ["haircut", "Beard   trim", "y".repeat(141)] }),
      []
    );
    expect(plan.addServices).toEqual(["Beard trim"]);
  });

  it("deletes only a service the guard just saw Google remove", () => {
    const plan = planCopySync(
      copy,
      listing({ serviceNames: ["Haircut"] }),
      removed(["Haircut", "Hair spa"], ["Haircut"])
    );
    expect(plan.deleteServices).toEqual(["Hair spa"]);
  });

  it("keeps a service that was never on Google, even though Google does not list it", () => {
    const plan = planCopySync(
      { ...copy, services: [...copy.services, { name: "Beard oil" }] },
      listing({ serviceNames: ["Haircut", "Hair spa"] }),
      []
    );
    expect(plan.deleteServices).toEqual([]);
  });

  it("never deletes the last service", () => {
    const plan = planCopySync(
      { ...copy, services: [{ name: "Haircut" }] },
      listing({ serviceNames: [] }),
      removed(["Haircut"], [])
    );
    expect(plan.deleteServices).toEqual([]);
  });

  it("deletes the last local service when a Google service replaces it in the same sync", () => {
    const plan = planCopySync(
      { ...copy, services: [{ name: "Haircut" }] },
      listing({ serviceNames: ["Facial"] }),
      removed(["Haircut"], ["Facial"])
    );
    expect(plan.addServices).toEqual(["Facial"]);
    expect(plan.deleteServices).toEqual(["Haircut"]);
  });

  it("ignores a services change whose old or new value was not recorded (an older row)", () => {
    const plan = planCopySync(copy, listing({ serviceNames: ["Haircut"] }), [
      { field: "services", beforeData: null, afterData: null },
    ]);
    expect(plan.deleteServices).toEqual([]);
  });
});
