import type { BusinessSnapshot } from "@/server/business/access";
import type { GbpReview } from "@/server/channels/gbp/types";

const generateStructured = jest.fn();
jest.mock("@/server/llm/gateway", () => ({
  generateStructured: (...args: unknown[]) => generateStructured(...args),
}));

import { draftReviewReply } from "@/server/reputation/draft-reply";

const business = {
  id: "biz_1",
  name: "Sharma Sweets",
  category: "Sweet shop",
  location: { city: "Indore" },
  services: [{ name: "Mithai" }],
} as unknown as BusinessSnapshot;

const review: GbpReview = {
  name: "accounts/1/locations/2/reviews/3",
  reviewId: "3",
  starRating: 5,
  comment: "Very tasty sweets and quick service",
  reviewerDisplayName: "Asha",
  createTime: null,
  updateTime: null,
  replyComment: null,
  replyUpdateTime: null,
};

/** The same review written in Hindi. */
const hindi: GbpReview = { ...review, comment: "बहुत अच्छी मिठाई" };

const earlier = "Thank you so much, Asha! We are delighted you enjoyed the sweets and we look forward to welcoming you again soon.";

function reply(text: string) {
  generateStructured.mockResolvedValueOnce({ data: { reply: text }, agentRunId: "run_1" });
}

/** The prompt text sent on the nth model call. */
function prompt(call: number): { system: string; user: string } {
  return generateStructured.mock.calls[call][0] as { system: string; user: string };
}

beforeEach(() => generateStructured.mockReset());

describe("draftReviewReply: language, voice and variety", () => {
  it("asks for the reviewer's own language and script", async () => {
    reply("आपका बहुत धन्यवाद, आशा जी।");
    await draftReviewReply({ business, review: hindi });
    expect(prompt(0).system).toMatch(/same language and script as the review/);
    expect(prompt(0).system).toMatch(/Write the whole reply in Hindi, in Devanagari script/);
    expect(prompt(0).system).not.toMatch(/Prefer English/);
  });

  it("asks for a specific mention only when the customer wrote something, never inventing one for a star-only review", async () => {
    reply("Thank you, Asha, we are glad you found the sweets tasty.");
    await draftReviewReply({ business, review });
    expect(prompt(0).system).toMatch(/Mention something specific/);

    reply("Thank you for the five stars, Asha. We hope to see you again soon.");
    await draftReviewReply({ business, review: { ...review, comment: null } });
    expect(prompt(1).system).not.toMatch(/Mention something specific/);
    expect(prompt(1).system).toMatch(/only a star rating/);
  });

  it("adds the owner's sign-off itself and tells the model not to write one", async () => {
    reply("Dhanyavaad Asha ji, aapko mithai pasand aayi, bahut khushi hui.");
    const drafted = await draftReviewReply({
      business,
      review,
      voice: { tone: "warm", signOff: "— Team Sharma", words: [] },
    });
    expect(drafted.reply.endsWith("\n\n— Team Sharma")).toBe(true);
    expect(prompt(0).system).toMatch(/Do not add a sign-off/);
    expect(prompt(0).user).toMatch(/brand voice.*warm/);
  });

  it("offers the owner's words only for a 4-5 star review, as one optional mention", async () => {
    reply("Thanks for the lovely words about our fresh sweets, Asha, do visit again.");
    await draftReviewReply({ business, review, voice: { tone: null, signOff: null, words: ["fresh"] } });
    expect(prompt(0).user).toMatch(/Words that suit this business: fresh\. Use at most one/);

    reply("We are sorry about your experience and would like to put it right, please call us.");
    await draftReviewReply({
      business,
      review: { ...review, starRating: 2 },
      voice: { tone: null, signOff: null, words: ["fresh"] },
    });
    expect(prompt(1).user).not.toMatch(/Words that suit/);
  });

  it("shows earlier replies to avoid, and tries once more when the first draft is a copy", async () => {
    reply(earlier);
    reply("Glad the mithai reached you in good time, Asha. Come back and try our festival boxes too.");
    const drafted = await draftReviewReply({ business, review, earlierReplies: [earlier] });
    expect(generateStructured).toHaveBeenCalledTimes(2);
    expect(prompt(0).user).toMatch(/do not repeat their wording/);
    expect(prompt(1).user).toMatch(/too close to an earlier reply/);
    expect(drafted.tooSimilar).toBe(false);
    expect(drafted.reply).toMatch(/festival boxes/);
  });

  it("flags a draft that is still a copy after the retry, and does not try a third time", async () => {
    reply(earlier);
    reply(earlier);
    const drafted = await draftReviewReply({ business, review, earlierReplies: [earlier] });
    expect(generateStructured).toHaveBeenCalledTimes(2);
    expect(drafted.tooSimilar).toBe(true);
  });

  it("makes one model call when the reply is already different", async () => {
    reply("Thank you for choosing us for your Diwali sweets, Asha. See you at the counter soon.");
    const drafted = await draftReviewReply({ business, review, earlierReplies: [earlier] });
    expect(generateStructured).toHaveBeenCalledTimes(1);
    expect(drafted.tooSimilar).toBe(false);
  });
});

describe("draftReviewReply: replying in the customer's language", () => {
  it("asks once more when the reply comes back in English, and keeps the right one", async () => {
    reply("Thank you for your kind words, Asha.");
    reply("आपका बहुत धन्यवाद, आशा जी।");
    const drafted = await draftReviewReply({ business, review: hindi });
    expect(prompt(1).user).toMatch(/not in Hindi/);
    expect(drafted).toMatchObject({ language: "Hindi", holdReason: null });
  });

  it("holds a reply that is still in the wrong language", async () => {
    reply("Thank you for your kind words, Asha.");
    reply("Thank you for your kind words, Asha.");
    const drafted = await draftReviewReply({ business, review: hindi });
    expect(drafted.holdReason).toBe("language");
  });

  it("keeps the English meaning, and holds the reply when that meaning breaks a reply rule", async () => {
    generateStructured.mockResolvedValueOnce({
      data: { reply: "अगली बार आपको छूट मिलेगी।", reviewEnglish: "Very good sweets", replyEnglish: "You get a 20% off discount next time." },
      agentRunId: "run_1",
    });
    const drafted = await draftReviewReply({ business, review: hindi });
    expect(drafted).toMatchObject({ reviewEnglish: "Very good sweets", holdReason: "wording" });
  });
});
