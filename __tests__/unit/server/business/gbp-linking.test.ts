import { findLocationsLinkedElsewhere } from "@/server/business/gbp-linking";

const findMany = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: { channelProfile: { findMany: (...args: unknown[]) => findMany(...args) } },
}));

beforeEach(() => {
  jest.resetAllMocks();
});

describe("findLocationsLinkedElsewhere", () => {
  it("skips the database when there is nothing to check", async () => {
    const result = await findLocationsLinkedElsewhere({
      organizationId: "org_1",
      provider: "google",
      resourceNames: [],
    });

    expect(result.size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("asks one bounded query, scoped to other workspaces and this provider's ids", async () => {
    findMany.mockResolvedValue([]);

    await findLocationsLinkedElsewhere({
      organizationId: "org_1",
      provider: "google",
      resourceNames: ["locations/1", "locations/2"],
    });

    expect(findMany).toHaveBeenCalledTimes(1);
    const args = findMany.mock.calls[0][0];
    expect(args.where.externalId.in).toEqual(["google:locations/1", "google:locations/2"]);
    expect(args.where.location.business.organizationId).toEqual({ not: "org_1" });
    expect(args.take).toBe(2);
    expect(args.select).toEqual({ externalId: true });
  });

  it("returns resource names, not provider-prefixed ids, for the listings taken elsewhere", async () => {
    findMany.mockResolvedValue([{ externalId: "sandbox:locations/2" }]);

    const result = await findLocationsLinkedElsewhere({
      organizationId: "org_1",
      provider: "sandbox",
      resourceNames: ["locations/1", "locations/2", "locations/3"],
    });

    expect([...result]).toEqual(["locations/2"]);
  });

  it("does not let a sandbox link hide the same resource name on real Google", async () => {
    // Ids are provider-prefixed, so `sandbox:locations/1` never matches `google:locations/1`.
    findMany.mockResolvedValue([]);

    await findLocationsLinkedElsewhere({
      organizationId: "org_1",
      provider: "google",
      resourceNames: ["locations/1"],
    });

    expect(findMany.mock.calls[0][0].where.externalId.in).toEqual(["google:locations/1"]);
  });
});
