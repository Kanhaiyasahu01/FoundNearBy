import { describeWithTestDatabase } from "@tests/helpers/test-database";

// The real local provider (in-process posts store, which enforces Google's button rules); the apply
// and verify jobs, the actions store and Postgres are real.
jest.mock("@/server/channels/gbp/factory", () => {
  const { LocalGbpProvider } = jest.requireActual("@/server/channels/gbp/local/provider");
  const provider = new LocalGbpProvider();
  return { getGbpProvider: () => provider };
});

const run = `pb_${Date.now().toString(36)}`;
const ctx = { attempt: 1, maxAttempts: 3, signal: new AbortController().signal };

describeWithTestDatabase("post apply with a button (real database)", () => {
  const orgIds: string[] = [];
  const jobKeys: string[] = [];

  async function seedApprovedPost(label: string, approvedPayload: Record<string, unknown>) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Cafe",
            type: "STOREFRONT",
            locations: {
              create: {
                city: "Pune",
                channels: {
                  create: {
                    channel: "GOOGLE_BUSINESS_PROFILE",
                    status: "CONNECTED",
                    externalId: `local:locations/${run}-${label}`,
                  },
                },
              },
            },
            recommendations: {
              create: { key: `post.${label}`, title: "Post", detail: "Post", severity: "INFO", evidenceLevel: "CANONICAL" },
            },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true, recommendations: { select: { id: true } } } } },
    });
    orgIds.push(org.id);
    const business = org.businesses[0];
    const action = await prisma.action.create({
      data: {
        businessId: business.id,
        recommendationId: business.recommendations[0].id,
        type: "GBP_LOCAL_POST",
        channel: "GOOGLE_BUSINESS_PROFILE",
        externalRef: `local:locations/${run}-${label}`,
        idempotencyKey: `${run}:${label}`,
        status: "APPROVED",
        payload: { summary: "Fresh menu", topicType: "STANDARD" },
        approvedPayload: { summary: "Fresh menu", topicType: "STANDARD", imageUrl: null, ...approvedPayload },
        approvedAt: new Date(),
      },
      select: { id: true },
    });
    jobKeys.push(`gbp.post.verify:${action.id}:1`);
    return action.id;
  }

  /** Send the post, read it back, and report the final status. */
  async function sendAndVerify(actionId: string) {
    const { handleGbpPostApply, handleGbpPostVerify } = await import("@/server/posts/jobs");
    const { prisma } = await import("@/lib/prisma");
    await handleGbpPostApply({ actionId }, ctx);
    await handleGbpPostVerify({ actionId });
    return prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { status: true, lastError: true } });
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.job.deleteMany({ where: { idempotencyKey: { in: jobKeys } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  describe("every button on every kind of post, from the form to the read-back", () => {
    const { parseButtonForm, POST_BUTTONS } = jest.requireActual("@/server/posts/button") as typeof import("@/server/posts/button");
    const { localPostPayloadSchema } = jest.requireActual("@/server/posts/payload") as typeof import("@/server/posts/payload");
    const { freezeLocalPost } = jest.requireActual("@/server/posts/freeze") as typeof import("@/server/posts/freeze");
    const { localGetPost } = jest.requireActual("@/server/channels/gbp/local/posts-store") as typeof import("@/server/channels/gbp/local/posts-store");

    const event = { title: "Festival week", startDate: "2027-03-01", startTime: null, endDate: "2027-03-03", endTime: null };
    const offer = { couponCode: null, redeemUrl: null, terms: null };
    const LINK = "https://example.com/go";

    /**
     * What the app does: read the form, store the proposal, freeze it at approval (optionally with the
     * owner's change on the approval screen), send it, and read it back. Returns the final status and
     * the post the replica holds.
     */
    async function endToEnd(input: {
      label: string;
      topicType: "STANDARD" | "EVENT" | "OFFER";
      type: string;
      url: string;
      hasPhone?: boolean;
      override?: { type: string; url: string };
    }) {
      const form = parseButtonForm({ rawType: input.type, rawUrl: input.url, topicType: input.topicType, hasPhone: input.hasPhone ?? true });
      if (!form.ok) throw new Error(`form refused: ${form.error}`);
      const proposal = localPostPayloadSchema.parse({
        summary: `Post for ${input.label}`,
        topicType: input.topicType,
        callToActionType: form.type,
        callToActionUrl: form.url,
        ...(input.topicType !== "STANDARD" ? { event } : {}),
        ...(input.topicType === "OFFER" ? { offer } : {}),
      });
      let button: { type: never; url: string | null } | undefined;
      if (input.override) {
        const changed = parseButtonForm({ rawType: input.override.type, rawUrl: input.override.url, topicType: "STANDARD", hasPhone: true });
        if (!changed.ok) throw new Error(`approval change refused: ${changed.error}`);
        button = { type: changed.type as never, url: changed.url };
      }
      const frozen = freezeLocalPost(proposal, null, "general", undefined, button);
      if (!frozen.ok) throw new Error(`freeze refused: ${frozen.error}`);
      const actionId = await seedApprovedPost(input.label, frozen.approved as unknown as Record<string, unknown>);
      const { prisma } = await import("@/lib/prisma");
      const status = await sendAndVerify(actionId);
      const row = await prisma.action.findUniqueOrThrow({ where: { id: actionId }, select: { approvedPayload: true } });
      const postName = (row.approvedPayload as { postName?: string }).postName;
      return { status: status.status, post: postName ? localGetPost(postName) : null, frozen: frozen.approved };
    }

    const typeCases = [
      ["NONE", ""],
      ["CALL", ""],
      ["BOOK", LINK],
      ["ORDER", LINK],
      ["SHOP", LINK],
      ["SIGN_UP", LINK],
      ["LEARN_MORE", LINK],
    ] as const;

    it.each(typeCases)("an update post with the %s button is sent and verified with that button", async (type, url) => {
      const result = await endToEnd({ label: `std-${type}`, topicType: "STANDARD", type, url });
      expect(result.status).toBe("VERIFIED");
      if (type === "NONE") {
        expect(result.post?.callToActionType).toBeNull();
      } else {
        expect(result.post?.callToActionType).toBe(type);
        expect(result.post?.callToActionUrl).toBe(type === "CALL" ? null : LINK);
      }
    });

    it.each([
      ["CALL", ""],
      ["BOOK", LINK],
    ] as const)("an event post keeps its %s button", async (type, url) => {
      const result = await endToEnd({ label: `evt-${type}`, topicType: "EVENT", type, url });
      expect(result.status).toBe("VERIFIED");
      expect(result.post?.topicType).toBe("EVENT");
      expect(result.post?.callToActionType).toBe(type);
    });

    it.each(["CALL", "BOOK"] as const)("an offer post asked to carry %s is sent with no button, because Google ignores it", async (type) => {
      const result = await endToEnd({ label: `off-${type}`, topicType: "OFFER", type, url: type === "CALL" ? "" : LINK });
      expect(result.status).toBe("VERIFIED");
      expect(result.post?.topicType).toBe("OFFER");
      expect(result.post?.callToActionType).toBeNull();
      expect(result.frozen.callToActionType).toBeNull();
    });

    it("lists exactly the six buttons Google offers", () => {
      expect([...POST_BUTTONS].sort()).toEqual(["BOOK", "CALL", "LEARN_MORE", "ORDER", "SHOP", "SIGN_UP"]);
    });

    it("on the approval screen the owner can change a drafted Call to Book, add a button to a plain draft, or remove one", async () => {
      const changed = await endToEnd({ label: "chg", topicType: "STANDARD", type: "CALL", url: "", override: { type: "BOOK", url: LINK } });
      expect(changed.status).toBe("VERIFIED");
      expect(changed.post?.callToActionType).toBe("BOOK");

      const added = await endToEnd({ label: "add", topicType: "STANDARD", type: "NONE", url: "", override: { type: "ORDER", url: LINK } });
      expect(added.post?.callToActionType).toBe("ORDER");

      const removed = await endToEnd({ label: "rem", topicType: "STANDARD", type: "BOOK", url: LINK, override: { type: "NONE", url: "" } });
      expect(removed.status).toBe("VERIFIED");
      expect(removed.post?.callToActionType).toBeNull();
    });

    it("refuses at the form: Call with no phone on the listing, and a link button with no link", () => {
      expect(parseButtonForm({ rawType: "CALL", rawUrl: "", topicType: "STANDARD", hasPhone: false }).ok).toBe(false);
      for (const type of ["BOOK", "ORDER", "SHOP", "SIGN_UP", "LEARN_MORE"]) {
        expect(parseButtonForm({ rawType: type, rawUrl: "", topicType: "STANDARD", hasPhone: true }).ok).toBe(false);
      }
    });

    it("does not call a post verified when Google shows a different button than the one approved", async () => {
      const { handleGbpPostApply, handleGbpPostVerify } = await import("@/server/posts/jobs");
      const { getGbpProvider } = await import("@/server/channels/gbp/factory");
      const actionId = await seedApprovedPost("mismatch", { callToActionType: "BOOK", callToActionUrl: LINK });
      await handleGbpPostApply({ actionId }, ctx);
      const provider = getGbpProvider();
      if (!provider) throw new Error("no provider");
      const real = provider.getLocalPost.bind(provider);
      const spy = jest.spyOn(provider, "getLocalPost").mockImplementation(async (...args) => {
        const post = await real(...args);
        return post ? { ...post, callToActionType: "CALL" } : post;
      });
      try {
        await expect(handleGbpPostVerify({ actionId })).rejects.toThrow(/button not confirmed/);
      } finally {
        spy.mockRestore();
      }
    });
  });

  it("sends a Call button with no link and verifies the button on read-back", async () => {
    const actionId = await seedApprovedPost("call", { callToActionType: "CALL", callToActionUrl: null });
    expect((await sendAndVerify(actionId)).status).toBe("VERIFIED");
  });

  it("sends a Book button with its link and verifies it", async () => {
    const actionId = await seedApprovedPost("book", {
      callToActionType: "BOOK",
      callToActionUrl: "https://example.com/book",
    });
    expect((await sendAndVerify(actionId)).status).toBe("VERIFIED");
  });

  it("still sends a post stored with only a link (Learn more) and one with no button", async () => {
    const legacy = await seedApprovedPost("legacy", { callToActionUrl: "https://example.com/menu" });
    const plain = await seedApprovedPost("plain", { callToActionUrl: null });
    expect((await sendAndVerify(legacy)).status).toBe("VERIFIED");
    expect((await sendAndVerify(plain)).status).toBe("VERIFIED");
  });
});
