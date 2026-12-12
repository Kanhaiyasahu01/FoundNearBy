import { markGoogleListingsDisconnected } from "@/server/business/gbp-disconnect";

const updateMany = jest.fn();

jest.mock("@/lib/prisma", () => ({
  prisma: { channelProfile: { updateMany: (...args: unknown[]) => updateMany(...args) } },
}));

beforeEach(() => {
  jest.resetAllMocks();
});

describe("markGoogleListingsDisconnected", () => {
  it("only downgrades this workspace's connected links made through this provider", async () => {
    updateMany.mockResolvedValue({ count: 1 });

    const count = await markGoogleListingsDisconnected({
      organizationId: "org_1",
      provider: "google",
    });

    expect(count).toBe(1);
    const args = updateMany.mock.calls[0][0];
    expect(args.where).toMatchObject({
      channel: "GOOGLE_BUSINESS_PROFILE",
      status: "CONNECTED",
      externalId: { startsWith: "google:" },
      location: { business: { organizationId: "org_1" } },
    });
    // Back to DISCOVERED; the external id stays so no other workspace can take the listing.
    expect(args.data).toEqual({ status: "DISCOVERED" });
  });
});
