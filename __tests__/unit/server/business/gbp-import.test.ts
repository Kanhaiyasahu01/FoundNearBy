import { Prisma } from "@/generated/prisma/client";
import {
  assertRelinkAllowed,
  GbpBusinessLinkedToOtherListingError,
  GbpListingAlreadyLinkedError,
  saveImportedProfile,
} from "@/server/business/gbp-import";
import type { Workspace } from "@/server/business/access";
import type { ProfileInput } from "@/server/business/schemas";

const transaction = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: { $transaction: (...args: unknown[]) => transaction(...args) },
}));

const workspace = { organizationId: "org_1", business: null } as unknown as Workspace;
const profile = {
  name: "Sharma Hair Studio",
  category: "Salon & Beauty Parlour",
  type: "STOREFRONT",
  city: "Pune",
  services: ["Haircut"],
} as unknown as ProfileInput;
const source = { provider: "google", locationResourceName: "locations/111" } as const;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("saveImportedProfile", () => {
  it("reports a unique-constraint violation as 'already linked'", async () => {
    transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      })
    );

    await expect(saveImportedProfile(workspace, profile, source)).rejects.toBeInstanceOf(
      GbpListingAlreadyLinkedError
    );
  });

  it("does not disguise other database failures as a linking conflict", async () => {
    transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Foreign key failed", {
        code: "P2003",
        clientVersion: "test",
      })
    );
    await expect(saveImportedProfile(workspace, profile, source)).rejects.toMatchObject({
      code: "P2003",
    });

    transaction.mockRejectedValue(new Error("connection lost"));
    await expect(saveImportedProfile(workspace, profile, source)).rejects.toThrow("connection lost");
  });
});

describe("assertRelinkAllowed", () => {
  it("allows a first link, the same listing, and moving off a test backend", () => {
    expect(() => assertRelinkAllowed(null, "google:locations/1")).not.toThrow();
    expect(() =>
      assertRelinkAllowed("google:locations/1", "google:locations/1")
    ).not.toThrow();
    expect(() =>
      assertRelinkAllowed("sandbox:locations/9", "google:locations/1")
    ).not.toThrow();
  });

  it("refuses to re-point a business already linked to a different real listing", () => {
    expect(() =>
      assertRelinkAllowed("google:locations/1", "google:locations/2")
    ).toThrow(GbpBusinessLinkedToOtherListingError);
  });
});

describe("saveImportedProfile in new-business mode", () => {
  const linkedActive = {
    id: "biz_a",
    name: "Business A",
    location: {
      id: "loc_a",
      channels: [
        {
          channel: "GOOGLE_BUSINESS_PROFILE",
          status: "CONNECTED",
          url: null,
          externalId: "google:locations/1",
        },
      ],
    },
    services: [],
  };
  const orgWithBusiness = {
    organizationId: "org_1",
    business: linkedActive,
    businesses: [{ id: "biz_a" }],
  } as unknown as Workspace;

  function fakeTx() {
    return {
      organization: { update: jest.fn() },
      business: {
        update: jest.fn(),
        create: jest.fn().mockResolvedValue({
          id: "biz_b",
          locations: [{ id: "loc_b" }],
        }),
      },
      location: { update: jest.fn(), create: jest.fn() },
      service: { deleteMany: jest.fn(), createMany: jest.fn() },
      channelProfile: { upsert: jest.fn() },
    };
  }

  it("creates another business, leaves the active one and the org name alone", async () => {
    const tx = fakeTx();
    transaction.mockImplementation((run: (t: unknown) => unknown) => run(tx));

    const result = await saveImportedProfile(orgWithBusiness, profile, {
      ...source,
      locationResourceName: "locations/2",
      mode: "new-business",
    });

    expect(result).toEqual({ businessId: "biz_b" });
    expect(tx.business.create).toHaveBeenCalledTimes(1);
    expect(tx.business.update).not.toHaveBeenCalled();
    expect(tx.location.update).not.toHaveBeenCalled();
    expect(tx.organization.update).not.toHaveBeenCalled();
    expect(tx.channelProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          locationId: "loc_b",
          externalId: "google:locations/2",
        }),
      })
    );
  });

  it("names a placeholder organization after its first business", async () => {
    const tx = fakeTx();
    transaction.mockImplementation((run: (t: unknown) => unknown) => run(tx));
    const empty = {
      organizationId: "org_1",
      business: null,
      businesses: [],
    } as unknown as Workspace;

    await saveImportedProfile(empty, profile, { ...source, mode: "new-business" });

    expect(tx.organization.update).toHaveBeenCalledTimes(1);
  });

  it("refuses the default relink when the active business is linked to another listing", async () => {
    await expect(
      saveImportedProfile(orgWithBusiness, profile, {
        ...source,
        locationResourceName: "locations/2",
      })
    ).rejects.toBeInstanceOf(GbpBusinessLinkedToOtherListingError);
    expect(transaction).not.toHaveBeenCalled();
  });
});
