import { describeWithTestDatabase } from "@tests/helpers/test-database";

/**
 * Booking and ordering links through the real propose, apply and verify code, the real action store and
 * Postgres. Google is an in-memory fake provider that behaves like the Place Actions API (the local
 * replica deliberately does not serve this: it is real-Google only).
 */
type FakeLink = {
  name: string;
  placeActionType: string;
  uri: string;
  isPreferred: boolean;
  isEditable: boolean;
  providerType: string | null;
};
const mockState: {
  offered: { placeActionType: string; displayName: string }[];
  links: FakeLink[];
  createCalls: { placeActionType: string; uri: string; isPreferred: boolean }[];
  failNextCreate: boolean;
} = { offered: [], links: [], createCalls: [], failNextCreate: false };

jest.mock("@/server/channels/gbp/factory", () => {
  const { LOCAL_CAPABILITIES } = jest.requireActual("@/server/channels/gbp/capabilities");
  const { GbpApiError } = jest.requireActual("@/server/channels/gbp/errors");
  const provider = {
    id: "local",
    isSandbox: true,
    displayName: "Test",
    capabilities: () => ({ ...LOCAL_CAPABILITIES, writeProfile: "supported", placeActions: "supported" }),
    grantStatus: async () => "managed",
    listPlaceActionTypes: async () => mockState.offered,
    listPlaceActionLinks: async () => mockState.links,
    createPlaceActionLink: async (_owner: unknown, _location: string, link: { placeActionType: string; uri: string; isPreferred: boolean }) => {
      mockState.createCalls.push(link);
      if (mockState.failNextCreate) {
        mockState.failNextCreate = false;
        throw new GbpApiError("Google is busy", 503);
      }
      const created = {
        name: `locations/1/placeActionLinks/${mockState.links.length + 1}`,
        placeActionType: link.placeActionType,
        uri: link.uri,
        isPreferred: link.isPreferred,
        isEditable: true,
        providerType: "MERCHANT",
      };
      mockState.links.push(created);
      return created;
    },
  };
  return { getGbpProvider: () => provider };
});

const run = `pa_${Date.now().toString(36)}`;
const ctx = { attempt: 1, maxAttempts: 3, signal: new AbortController().signal };
const LINK = "https://book.example.com/a";

describeWithTestDatabase("booking and ordering links (real database)", () => {
  const orgIds: string[] = [];
  const jobKeys: string[] = [];
  let seq = 0;

  async function seedBusiness(label: string) {
    const { prisma } = await import("@/lib/prisma");
    seq += 1;
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
            locations: {
              create: {
                city: "Pune",
                isPrimary: true,
                channels: {
                  create: {
                    channel: "GOOGLE_BUSINESS_PROFILE",
                    status: "CONNECTED",
                    externalId: `local:locations/${run}-${seq}`,
                  },
                },
              },
            },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  /** What the app does on approval: freeze the proposal as the only thing the worker may send. */
  async function approve(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    const row = await prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { payload: true } });
    await prisma.action.update({
      where: { id: actionId },
      data: { status: "APPROVED", approvedPayload: row.payload as object, approvedAt: new Date() },
    });
    jobKeys.push(`gbp.placeaction.verify:${actionId}:1`);
  }

  async function status(actionId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { status: true, lastError: true, approvedPayload: true } });
  }

  async function sendAndVerify(actionId: string) {
    const { handleGbpPlaceActionApply, handleGbpPlaceActionVerify } = await import("@/server/placeactions/jobs");
    await handleGbpPlaceActionApply({ actionId }, ctx);
    await handleGbpPlaceActionVerify({ actionId });
    return status(actionId);
  }

  async function propose(businessId: string, uri: string = LINK, type: string = "APPOINTMENT") {
    const { proposePlaceActionLink } = await import("@/server/placeactions/propose");
    return proposePlaceActionLink(businessId, { placeActionType: type, uri });
  }

  beforeEach(() => {
    mockState.offered = [{ placeActionType: "APPOINTMENT", displayName: "Book an appointment" }];
    mockState.links = [];
    mockState.createCalls = [];
    mockState.failNextCreate = false;
  });

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.job.deleteMany({ where: { idempotencyKey: { in: jobKeys } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("proposes a link Google offers, as one awaiting-approval action, and sends nothing", async () => {
    const businessId = await seedBusiness("propose");
    const result = await propose(businessId);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { prisma } = await import("@/lib/prisma");
    const action = await prisma.action.findUniqueOrThrow({ where: { id: result.actionId } });
    expect(action).toMatchObject({ type: "GBP_PLACE_ACTION_LINK", status: "AWAITING_APPROVAL", businessId });
    expect(action.payload).toEqual({ placeActionType: "APPOINTMENT", uri: LINK });
    expect(mockState.createCalls).toHaveLength(0);
  });

  it("refuses a type Google does not offer this listing, a link already there, and an unsafe address", async () => {
    const businessId = await seedBusiness("refuse");

    const notOffered = await propose(businessId, LINK, "FOOD_ORDERING");
    expect(notOffered.ok).toBe(false);
    if (!notOffered.ok) expect(notOffered.error).toMatch(/does not offer/);

    mockState.links = [{ name: "locations/1/placeActionLinks/1", placeActionType: "APPOINTMENT", uri: "https://BOOK.example.com/a/", isPreferred: true, isEditable: true, providerType: "MERCHANT" }];
    const exists = await propose(businessId, LINK);
    expect(exists.ok).toBe(false);
    if (!exists.ok) expect(exists.error).toMatch(/already on your Google profile/);

    mockState.links = [];
    expect((await propose(businessId, "http://book.example.com/a")).ok).toBe(false);
    expect((await propose(businessId, "https://localhost/a")).ok).toBe(false);
  });

  it("opens the same waiting action when the same link is proposed twice (a double tap)", async () => {
    const businessId = await seedBusiness("double");
    const first = await propose(businessId, LINK);
    const second = await propose(businessId, "https://BOOK.example.com/a/");
    expect(first.ok && second.ok && first.actionId === second.actionId).toBe(true);
  });

  it("sends the approved link as the main link, then verifies it on read-back", async () => {
    const businessId = await seedBusiness("send");
    const result = await propose(businessId);
    if (!result.ok) throw new Error(result.error);
    await approve(result.actionId);

    const final = await sendAndVerify(result.actionId);
    expect(final.status).toBe("VERIFIED");
    expect(mockState.createCalls).toEqual([{ placeActionType: "APPOINTMENT", uri: LINK, isPreferred: true }]);
    expect((final.approvedPayload as { linkName?: string }).linkName).toMatch(/placeActionLinks/);
  });

  it("does not take the main spot from a link that is already there, such as a partner's", async () => {
    const businessId = await seedBusiness("preferred");
    mockState.links = [{ name: "locations/1/placeActionLinks/9", placeActionType: "APPOINTMENT", uri: "https://partner.example.com", isPreferred: true, isEditable: false, providerType: "AGGREGATOR_3P" }];
    const result = await propose(businessId);
    if (!result.ok) throw new Error(result.error);
    await approve(result.actionId);

    expect((await sendAndVerify(result.actionId)).status).toBe("VERIFIED");
    expect(mockState.createCalls[0].isPreferred).toBe(false);
  });

  it("does not create a second link when Google already has this exact one (an earlier send whose answer was lost)", async () => {
    const businessId = await seedBusiness("already");
    const result = await propose(businessId);
    if (!result.ok) throw new Error(result.error);
    await approve(result.actionId);
    // Google accepted it, but our answer was lost: the link is on the listing, never re-created.
    mockState.links = [{ name: "locations/1/placeActionLinks/2", placeActionType: "APPOINTMENT", uri: "https://book.example.com/a/", isPreferred: true, isEditable: true, providerType: "MERCHANT" }];

    expect((await sendAndVerify(result.actionId)).status).toBe("VERIFIED");
    expect(mockState.createCalls).toHaveLength(0);
  });

  it("fails clearly when Google stopped offering the link type between the proposal and the send", async () => {
    const businessId = await seedBusiness("gone");
    const result = await propose(businessId);
    if (!result.ok) throw new Error(result.error);
    await approve(result.actionId);
    mockState.offered = [];

    const { handleGbpPlaceActionApply } = await import("@/server/placeactions/jobs");
    await handleGbpPlaceActionApply({ actionId: result.actionId }, ctx);
    const row = await status(result.actionId);
    expect(row.status).toBe("FAILED");
    expect(row.lastError).toMatch(/no longer offers/);
    expect(mockState.createCalls).toHaveLength(0);
  });

  it("puts the action back to approved and retries after a Google error, ending with exactly one link", async () => {
    const businessId = await seedBusiness("retry");
    const result = await propose(businessId);
    if (!result.ok) throw new Error(result.error);
    await approve(result.actionId);
    mockState.failNextCreate = true;

    const { handleGbpPlaceActionApply, handleGbpPlaceActionVerify } = await import("@/server/placeactions/jobs");
    await expect(handleGbpPlaceActionApply({ actionId: result.actionId }, ctx)).rejects.toThrow(/busy/);
    expect((await status(result.actionId)).status).toBe("APPROVED");

    await handleGbpPlaceActionApply({ actionId: result.actionId }, ctx);
    await handleGbpPlaceActionVerify({ actionId: result.actionId });
    expect((await status(result.actionId)).status).toBe("VERIFIED");
    expect(mockState.links).toHaveLength(1);
  });

  it("never lets the automation approve it: a link always waits for the owner", async () => {
    const businessId = await seedBusiness("auto");
    const result = await propose(businessId);
    if (!result.ok) throw new Error(result.error);
    const { maybeAutoApproveActions } = await import("@/server/automation/auto-approve");
    expect((await maybeAutoApproveActions(businessId, [result.actionId])).approved).toBe(0);
    expect((await status(result.actionId)).status).toBe("AWAITING_APPROVAL");
  });
});
