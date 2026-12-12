import { destination } from "@tests/helpers/redirect";
import { parseReviewReplyRules } from "@/server/reputation/reply-rules";

const requireRole = jest.fn();
const getWorkspace = jest.fn();
const listReplyTemplates = jest.fn();
const businessUpdate = jest.fn();

jest.mock("next/navigation", () => ({
  redirect: (path: string) => jest.requireActual("@tests/helpers/redirect").throwRedirect(path),
}));
jest.mock("@/lib/prisma", () => ({
  prisma: { business: { update: (...args: unknown[]) => businessUpdate(...args) } },
}));
jest.mock("@/server/auth/guards", () => ({
  requireRole: (...args: unknown[]) => requireRole(...args),
}));
jest.mock("@/server/business/access", () => ({ getWorkspace: () => getWorkspace() }));
jest.mock("@/server/reputation/templates", () => ({
  listReplyTemplates: (...args: unknown[]) => listReplyTemplates(...args),
}));

import { Prisma } from "@/generated/prisma/client";
import { saveBrandVoiceAction, saveReviewReplyRulesAction } from "@/server/reputation/reply-rules-actions";

const READY = {
  organizationId: "org_1",
  business: { id: "biz_1", onboardingStatus: "STARTER_COMPLETE", location: { phone: "1", channels: [] }, services: [{ id: "s" }] },
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

/** The rules the action stored, read back the way the app reads them. */
function storedRules() {
  const call = businessUpdate.mock.calls[0][0] as {
    where: { id: string };
    data: { reviewReplyRules: unknown };
  };
  return { where: call.where, rules: parseReviewReplyRules(call.data.reviewReplyRules, false) };
}

beforeEach(() => {
  jest.resetAllMocks();
  requireRole.mockResolvedValue({ id: "user_1" });
  getWorkspace.mockResolvedValue(READY);
  listReplyTemplates.mockResolvedValue([{ id: "tpl_own", title: "Thanks", body: "Thank you!", sortOrder: 0 }]);
  businessUpdate.mockResolvedValue({});
});

describe("saveReviewReplyRulesAction", () => {
  it("saves what the owner chose for the session's own business and returns to Automation", async () => {
    const result = await destination(() =>
      saveReviewReplyRulesAction(
        form({
          mode_5: "AI_AUTO",
          tone_5: "  warm and   short ",
          mode_4: "TEMPLATE",
          template_4: "tpl_own",
          mode_3: "TEMPLATE",
          template_3: "tpl_own",
        })
      )
    );

    expect(result).toBe("/automation?saved=1");
    const { where, rules } = storedRules();
    expect(where).toEqual({ id: "biz_1" });
    expect(rules.stars[5]).toEqual({ mode: "AI_AUTO", templateId: null, tone: "warm and short" });
    expect(rules.stars[4]).toEqual({ mode: "TEMPLATE", templateId: "tpl_own", tone: null });
    expect(rules.stars[3].mode).toBe("TEMPLATE");
    expect(rules.updatedAt).toBeInstanceOf(Date);
  });

  it("holds a forged form to the limits: 1 to 3 stars never automatic or ignored", async () => {
    await destination(() =>
      saveReviewReplyRulesAction(
        form({ mode_1: "AI_AUTO", mode_2: "IGNORE", mode_3: "AI_AUTO", mode_5: "IGNORE" })
      )
    );

    const { rules } = storedRules();
    expect(rules.stars[1].mode).toBe("AI_APPROVAL");
    expect(rules.stars[2].mode).toBe("AI_APPROVAL");
    expect(rules.stars[3].mode).toBe("AI_APPROVAL");
    // Ignoring is allowed for 5 stars.
    expect(rules.stars[5].mode).toBe("IGNORE");
  });

  it("ignores another business's template and an unknown mode", async () => {
    await destination(() =>
      saveReviewReplyRulesAction(
        form({
          mode_5: "TEMPLATE",
          template_5: "tpl_someone_elses",
          mode_4: "SEND_EVERYTHING_NOW",
          tone_4: "x",
        })
      )
    );

    const { rules } = storedRules();
    // A template that is not this business's is dropped, so there is nothing to send: ask the owner.
    expect(rules.stars[5]).toEqual({ mode: "AI_APPROVAL", templateId: null, tone: null });
    expect(rules.stars[4].mode).toBe("AI_APPROVAL");
  });

  it("takes the business from the session, never from the form", async () => {
    await destination(() =>
      saveReviewReplyRulesAction(form({ mode_5: "AI_APPROVAL", businessId: "biz_forged" }))
    );

    expect(storedRules().where).toEqual({ id: "biz_1" });
  });

  it("sends a signed-in user with no business to onboarding without saving", async () => {
    getWorkspace.mockResolvedValue({ organizationId: "org_1", business: null });

    expect(await destination(() => saveReviewReplyRulesAction(form({})))).toBe("/onboarding");
    expect(businessUpdate).not.toHaveBeenCalled();
  });
});

describe("saveBrandVoiceAction", () => {
  it("saves a cleaned voice to the session's business, and only the voice column (the star rules are untouched)", async () => {
    const result = await destination(() =>
      saveBrandVoiceAction(
        form({ voice_tone: "  warm \n and short ", voice_signoff: "— Team Sharma", voice_words: "fresh, family-run", businessId: "biz_forged" })
      )
    );

    expect(result).toBe("/automation?saved=1");
    const call = businessUpdate.mock.calls[0][0] as { where: { id: string }; data: Record<string, unknown> };
    expect(call.where).toEqual({ id: "biz_1" });
    expect(Object.keys(call.data)).toEqual(["brandVoice"]);
    expect(call.data.brandVoice).toEqual({ tone: "warm and short", signOff: "— Team Sharma", words: ["fresh", "family-run"] });
  });

  it("clears the voice when every field is empty", async () => {
    await destination(() => saveBrandVoiceAction(form({ voice_tone: "", voice_signoff: "  ", voice_words: "" })));

    const call = businessUpdate.mock.calls[0][0] as { data: { brandVoice: unknown } };
    expect(call.data.brandVoice).toBe(Prisma.DbNull);
  });

  it("sends a signed-in user with no business to onboarding without saving", async () => {
    getWorkspace.mockResolvedValue({ organizationId: "org_1", business: null });

    expect(await destination(() => saveBrandVoiceAction(form({})))).toBe("/onboarding");
    expect(businessUpdate).not.toHaveBeenCalled();
  });
});
