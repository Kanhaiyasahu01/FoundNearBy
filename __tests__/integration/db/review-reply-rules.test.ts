import { describeWithTestDatabase } from "@tests/helpers/test-database";
import { SANDBOX_CAPABILITIES } from "@/server/channels/gbp/capabilities";
import { LlmNotConfiguredError } from "@/server/llm/errors";
import { buildStoredRules, type StarRule } from "@/server/reputation/reply-rules";
import type { GbpReview } from "@/server/channels/gbp/types";

/**
 * Per-star review reply rules (ADR 0029) through the real review sync and the
 * real auto-approver: one case per star and mode. Google is a fake provider that
 * returns crafted reviews, and the AI drafter is mocked; everything else (rules,
 * guardrails, Prisma, the action spine) is real.
 */
let reviews: GbpReview[] = [];
jest.mock("@/server/channels/gbp/factory", () => ({
  getGbpProvider: () => ({
    id: "sandbox",
    isSandbox: true,
    displayName: "Test",
    capabilities: () => ({ ...SANDBOX_CAPABILITIES }),
    grantStatus: async () => "managed",
    listLocations: async () => [],
    listReviews: async () => reviews,
  }),
}));

const draftReviewReply = jest.fn();
jest.mock("@/server/reputation/draft-reply", () => ({
  draftReviewReply: (...args: unknown[]) => draftReviewReply(...args),
}));
// The in-process runner would try to send approved replies; these tests only look at the decision.
jest.mock("@/server/jobs/kick", () => ({ kickJobs: jest.fn(), runDueJobs: jest.fn() }));

const run = `rr_${Date.now().toString(36)}`;
const rule = (mode: StarRule["mode"], extra: Partial<StarRule> = {}): StarRule => ({
  mode,
  templateId: null,
  tone: null,
  ...extra,
});
/** The rules were saved a minute ago, so replies created now count as "after the change". */
const savedAt = () => new Date(Date.now() - 60_000);

function review(star: 1 | 2 | 3 | 4 | 5, label: string): GbpReview {
  return {
    name: `accounts/1/locations/${run}/reviews/${label}-${star}`,
    reviewId: `${label}-${star}`,
    starRating: star,
    comment: `A ${star} star comment`,
    reviewerDisplayName: "Asha",
    createTime: new Date().toISOString(),
    updateTime: new Date().toISOString(),
    replyComment: null,
    replyUpdateTime: null,
  };
}

describeWithTestDatabase("per-star review reply rules (real database)", () => {
  const orgIds: string[] = [];
  let seq = 0;

  async function seedBusiness(
    label: string,
    options: {
      rules?: Parameters<typeof buildStoredRules>[0];
      rulesSavedAt?: Date;
      legacyAuto?: boolean;
      category?: string;
    } = {}
  ) {
    const { prisma } = await import("@/lib/prisma");
    seq += 1;
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: options.category ?? "Salon",
            type: "STOREFRONT",
            automationPolicy: options.legacyAuto
              ? { GBP_REVIEW_REPLY: "AUTO_APPROVE" }
              : undefined,
            reviewReplyRules: options.rules
              ? buildStoredRules(options.rules, options.rulesSavedAt ?? savedAt())
              : undefined,
            locations: {
              create: {
                city: "Pune",
                isPrimary: true,
                channels: {
                  create: {
                    channel: "GOOGLE_BUSINESS_PROFILE",
                    status: "CONNECTED",
                    source: "IMPORTED",
                    externalId: `sandbox:locations/${run}-${seq}`,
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

  async function sync(businessId: string) {
    const { handleGbpReviewsSync } = await import("@/server/reputation/jobs");
    await handleGbpReviewsSync({ businessId });
  }

  async function actionFor(businessId: string, reviewId: string) {
    const { prisma } = await import("@/lib/prisma");
    return prisma.action.findUnique({
      where: { idempotencyKey: `gbp.review.reply:${businessId}:${reviewId}` },
      select: { status: true, autoApproved: true, payload: true },
    });
  }

  const replyOf = (a: { payload: unknown } | null) =>
    (a?.payload as { reply?: string } | undefined)?.reply;
  const sourceOf = (a: { payload: unknown } | null) =>
    (a?.payload as { replySource?: string } | undefined)?.replySource;

  beforeAll(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    draftReviewReply.mockReset();
    draftReviewReply.mockResolvedValue({ reply: "Thank you so much, we appreciate it.", agentRunId: "r" });
    reviews = [];
  });

  it("AI automatic sends 4 and 5 stars on its own, and 1 to 3 stars always wait, even with the most permissive rules", async () => {
    const businessId = await seedBusiness("auto", {
      // Everything set as automatic as the owner could try (1-3 are coerced when read).
      rules: {
        1: rule("AI_AUTO"),
        2: rule("AI_AUTO"),
        3: rule("AI_AUTO"),
        4: rule("AI_AUTO"),
        5: rule("AI_AUTO"),
      },
    });
    reviews = ([1, 2, 3, 4, 5] as const).map((s) => review(s, "a"));

    await sync(businessId);

    for (const star of [4, 5]) {
      expect(await actionFor(businessId, `a-${star}`)).toMatchObject({
        status: "APPROVED",
        autoApproved: true,
      });
    }
    for (const star of [1, 2, 3]) {
      expect(await actionFor(businessId, `a-${star}`)).toMatchObject({
        status: "AWAITING_APPROVAL",
        autoApproved: false,
      });
    }
  });

  it("AI with approval drafts every star and sends none by itself", async () => {
    const businessId = await seedBusiness("approval", {
      rules: { 4: rule("AI_APPROVAL"), 5: rule("AI_APPROVAL") },
    });
    reviews = ([1, 4, 5] as const).map((s) => review(s, "p"));

    await sync(businessId);

    for (const star of [1, 4, 5]) {
      const action = await actionFor(businessId, `p-${star}`);
      expect(action?.status).toBe("AWAITING_APPROVAL");
      expect(sourceOf(action)).toBe("ai");
    }
  });

  it("template mode sends the owner's own text for 4 and 5 stars, and only drafts it for 3", async () => {
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("template");
    const template = await prisma.replyTemplate.create({
      data: { businessId, title: "Thanks", body: "Thank you for visiting. See you again soon!" },
      select: { id: true },
    });
    await prisma.business.update({
      where: { id: businessId },
      data: {
        reviewReplyRules: buildStoredRules(
          {
            5: rule("TEMPLATE", { templateId: template.id }),
            3: rule("TEMPLATE", { templateId: template.id }),
          },
          savedAt()
        ),
      },
    });
    reviews = ([3, 5] as const).map((s) => review(s, "t"));

    await sync(businessId);

    const five = await actionFor(businessId, "t-5");
    expect(replyOf(five)).toBe("Thank you for visiting. See you again soon!");
    expect(sourceOf(five)).toBe("template");
    expect(five).toMatchObject({ status: "APPROVED", autoApproved: true });
    const three = await actionFor(businessId, "t-3");
    expect(replyOf(three)).toBe("Thank you for visiting. See you again soon!");
    expect(three).toMatchObject({ status: "AWAITING_APPROVAL", autoApproved: false });
    // No AI call was needed for either.
    expect(draftReviewReply).not.toHaveBeenCalled();
  });

  it("falls back to an AI draft that waits when the chosen template is gone", async () => {
    const businessId = await seedBusiness("missing-template", {
      rules: { 5: rule("TEMPLATE", { templateId: "does-not-exist" }) },
    });
    reviews = [review(5, "m")];

    await sync(businessId);

    expect(await actionFor(businessId, "m-5")).toMatchObject({
      status: "AWAITING_APPROVAL",
      autoApproved: false,
    });
  });

  it("ignore creates no reply for 4 and 5 stars, but a 2 star review still raises a draft for the owner", async () => {
    const businessId = await seedBusiness("ignore", {
      rules: { 4: rule("IGNORE"), 5: rule("IGNORE"), 2: rule("IGNORE") },
    });
    reviews = ([2, 4, 5] as const).map((s) => review(s, "i"));

    await sync(businessId);

    expect(await actionFor(businessId, "i-4")).toBeNull();
    expect(await actionFor(businessId, "i-5")).toBeNull();
    expect(await actionFor(businessId, "i-2")).toMatchObject({ status: "AWAITING_APPROVAL" });
  });

  it("passes the owner's tone note for that star to the AI, and only that star's", async () => {
    const businessId = await seedBusiness("tone", {
      rules: {
        5: rule("AI_APPROVAL", { tone: "warm and very short" }),
        4: rule("AI_APPROVAL", { tone: "formal" }),
      },
    });
    reviews = [review(5, "n")];

    await sync(businessId);

    expect(draftReviewReply).toHaveBeenCalledTimes(1);
    expect(draftReviewReply).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "warm and very short" })
    );
  });

  it("gives the AI the owner's brand voice and the replies already given, including drafts made in the same pass", async () => {
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("voice", { rules: { 5: rule("AI_APPROVAL") } });
    await prisma.business.update({
      where: { id: businessId },
      data: { brandVoice: { tone: "warm", signOff: "— Team", words: ["fresh"] } },
    });
    const answered = { ...review(5, "done"), replyComment: "Thanks for coming, see you soon.", replyUpdateTime: new Date().toISOString() };
    reviews = [answered, review(5, "v1"), review(5, "v2")];
    draftReviewReply
      .mockResolvedValueOnce({ reply: "First new draft.", agentRunId: "r", tooSimilar: false })
      .mockResolvedValueOnce({ reply: "Second new draft.", agentRunId: "r", tooSimilar: false });

    await sync(businessId);

    const [firstCall, secondCall] = draftReviewReply.mock.calls.map((c) => c[0] as { voice: unknown; earlierReplies: string[] });
    expect(firstCall.voice).toEqual({ tone: "warm", signOff: "— Team", words: ["fresh"] });
    expect(firstCall.earlierReplies).toContain("Thanks for coming, see you soon.");
    // The second draft is shown the first one, so five new reviews do not get five near copies.
    expect(secondCall.earlierReplies[0]).toBe("First new draft.");
  });

  it("holds a draft that is still too like an earlier reply for the owner, even when the star rule is automatic", async () => {
    const businessId = await seedBusiness("similar", { rules: { 5: rule("AI_AUTO") } });
    reviews = [review(5, "sim")];
    draftReviewReply.mockResolvedValue({ reply: "Thank you so much, we appreciate it.", agentRunId: "r", tooSimilar: true });

    await sync(businessId);

    const action = await actionFor(businessId, "sim-5");
    expect(action).toMatchObject({ status: "AWAITING_APPROVAL", autoApproved: false });
    expect(sourceOf(action)).toBe("ai");
    expect((action?.payload as { tooSimilar?: boolean }).tooSimilar).toBe(true);
  });

  it("answers a long backlog a few a day: old reviews are drafted up to the quota, new ones always, and nothing is drafted twice", async () => {
    const { prisma } = await import("@/lib/prisma");
    const businessId = await seedBusiness("drip", { rules: { 5: rule("AI_APPROVAL") } });
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const old = (label: string, days: number) => ({ ...review(5, label), createTime: daysAgo(days) });
    reviews = [old("b1", 10), old("b2", 11), old("b3", 12), old("b4", 13), old("b5", 14), review(5, "fresh")];

    await sync(businessId);

    // The fresh review and the three newest old ones; the two oldest wait.
    expect(await actionFor(businessId, "fresh-5")).not.toBeNull();
    for (const id of ["b1-5", "b2-5", "b3-5"]) expect(await actionFor(businessId, id)).not.toBeNull();
    for (const id of ["b4-5", "b5-5"]) expect(await actionFor(businessId, id)).toBeNull();
    const backlogDrafted = await actionFor(businessId, "b1-5");
    expect((backlogDrafted?.payload as { backlog?: boolean }).backlog).toBe(true);
    expect(((await actionFor(businessId, "fresh-5"))?.payload as { backlog?: boolean }).backlog).toBeUndefined();
    expect(draftReviewReply).toHaveBeenCalledTimes(4);

    // The same day again: still waiting, and the cards that exist are not drafted a second time.
    draftReviewReply.mockClear();
    await sync(businessId);
    expect(draftReviewReply).not.toHaveBeenCalled();
    expect(await actionFor(businessId, "b4-5")).toBeNull();

    // A day later the quota is fresh and the next old reviews are drafted.
    await prisma.action.updateMany({
      where: { businessId, type: "GBP_REVIEW_REPLY" },
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    await sync(businessId);
    expect(await actionFor(businessId, "b4-5")).not.toBeNull();
    expect(await actionFor(businessId, "b5-5")).not.toBeNull();
    expect(draftReviewReply).toHaveBeenCalledTimes(2);
  });

  it("never sends a reply to an old review on its own, even when the star rule is automatic; a new review still goes", async () => {
    const businessId = await seedBusiness("old-auto", { rules: { 5: rule("AI_AUTO") } });
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    reviews = [{ ...review(5, "oldie"), createTime: tenDaysAgo }, review(5, "newbie")];

    await sync(businessId);

    expect(await actionFor(businessId, "oldie-5")).toMatchObject({ status: "AWAITING_APPROVAL", autoApproved: false });
    expect(await actionFor(businessId, "newbie-5")).toMatchObject({ status: "APPROVED", autoApproved: true });
  });

  it("with no saved rules it behaves exactly as before: the old switch decides 4 and 5 stars", async () => {
    const off = await seedBusiness("legacy-off");
    const on = await seedBusiness("legacy-on", { legacyAuto: true });
    reviews = ([3, 5] as const).map((s) => review(s, "l"));

    await sync(off);
    await sync(on);

    expect(await actionFor(off, "l-5")).toMatchObject({ status: "AWAITING_APPROVAL" });
    expect(await actionFor(on, "l-5")).toMatchObject({ status: "APPROVED", autoApproved: true });
    expect(await actionFor(on, "l-3")).toMatchObject({ status: "AWAITING_APPROVAL" });
  });

  it("never sends a generic stub on its own: with the AI off, AI automatic waits", async () => {
    const businessId = await seedBusiness("stub", { rules: { 5: rule("AI_AUTO") } });
    draftReviewReply.mockRejectedValue(new LlmNotConfiguredError());
    reviews = [review(5, "s")];

    await sync(businessId);

    const action = await actionFor(businessId, "s-5");
    expect(action).toMatchObject({ status: "AWAITING_APPROVAL", autoApproved: false });
    expect(sourceOf(action)).toBe("stub");
  });

  it("turning a rule on does not publish drafts that were already waiting", async () => {
    const { prisma } = await import("@/lib/prisma");
    // A 5 star draft is waiting from before (the rules were off).
    const businessId = await seedBusiness("backlog");
    reviews = [review(5, "old")];
    await sync(businessId);
    expect(await actionFor(businessId, "old-5")).toMatchObject({ status: "AWAITING_APPROVAL" });

    // The owner now sets 5 stars to automatic, and a newer review arrives.
    await prisma.business.update({
      where: { id: businessId },
      data: { reviewReplyRules: buildStoredRules({ 5: rule("AI_AUTO") }, new Date()) },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    reviews = [review(5, "old"), review(5, "new")];
    await sync(businessId);

    expect(await actionFor(businessId, "old-5")).toMatchObject({
      status: "AWAITING_APPROVAL",
      autoApproved: false,
    });
    expect(await actionFor(businessId, "new-5")).toMatchObject({
      status: "APPROVED",
      autoApproved: true,
    });
  });

  it("still applies the category guardrails to an automatic reply", async () => {
    const businessId = await seedBusiness("pack", {
      category: "Pharmacy",
      rules: { 5: rule("AI_AUTO") },
    });
    draftReviewReply.mockResolvedValue({
      reply: "This medicine cures everything with no side effects.",
      agentRunId: "r",
    });
    reviews = [review(5, "g")];

    await sync(businessId);

    expect(await actionFor(businessId, "g-5")).toMatchObject({
      status: "AWAITING_APPROVAL",
      autoApproved: false,
    });
  });
});
