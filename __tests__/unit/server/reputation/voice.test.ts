import {
  applySignOff,
  cleanBrandVoice,
  devanagariShare,
  findTooSimilar,
  isEmptyVoice,
  parseBrandVoice,
  replySimilarity,
  wordsForStars,
} from "@/server/reputation/voice";

describe("cleanBrandVoice: what the owner types becomes a small, safe voice", () => {
  it("keeps one-line fields, trims, and bounds them", () => {
    const voice = cleanBrandVoice({ tone: "  warm \n and   short ", signOff: " — Team Sharma ", words: "fresh, family-run" });
    expect(voice).toEqual({ tone: "warm and short", signOff: "— Team Sharma", words: ["fresh", "family-run"] });
    expect(cleanBrandVoice({ tone: "x".repeat(500) }).tone).toHaveLength(200);
    expect(cleanBrandVoice({ signOff: "y".repeat(500) }).signOff).toHaveLength(80);
  });

  it("makes the word list distinct, at most five, and within its length limit", () => {
    expect(cleanBrandVoice({ words: "Fresh, fresh, a, b, c, d, e, f" }).words).toEqual(["Fresh", "a", "b", "c", "d"]);
    const long = cleanBrandVoice({ words: Array.from({ length: 5 }, () => "w".repeat(30)).join(",") });
    expect(long.words.join(", ").length).toBeLessThanOrEqual(120);
  });

  it("treats blanks and non-text as nothing set", () => {
    const voice = cleanBrandVoice({ tone: "   ", signOff: 5, words: null });
    expect(voice).toEqual({ tone: null, signOff: null, words: [] });
    expect(isEmptyVoice(voice)).toBe(true);
  });
});

describe("parseBrandVoice: reading what is stored", () => {
  it("reads a stored voice and shrugs off anything unreadable", () => {
    expect(parseBrandVoice({ tone: "kind", signOff: null, words: ["fresh"] })).toEqual({ tone: "kind", signOff: null, words: ["fresh"] });
    expect(isEmptyVoice(parseBrandVoice(null))).toBe(true);
    expect(isEmptyVoice(parseBrandVoice("nonsense"))).toBe(true);
  });
});

describe("wordsForStars: no keywords in an unhappy customer's reply", () => {
  const voice = { tone: null, signOff: null, words: ["fresh"] };
  it("offers words only for 4-5 stars", () => {
    expect(wordsForStars(voice, 5)).toEqual(["fresh"]);
    expect(wordsForStars(voice, 4)).toEqual(["fresh"]);
    expect(wordsForStars(voice, 3)).toEqual([]);
    expect(wordsForStars(voice, null)).toEqual([]);
  });
});

describe("applySignOff: the ending is exact and never doubled", () => {
  it("adds the sign-off on its own line", () => {
    expect(applySignOff("Thank you!", "— Team Sharma")).toBe("Thank you!\n\n— Team Sharma");
  });

  it("does not repeat a sign-off the reply already ends with", () => {
    expect(applySignOff("Thank you!\n— team sharma", "— Team Sharma")).toBe("Thank you!\n— team sharma");
  });

  it("returns the reply as it is with no sign-off, and stays within the limit", () => {
    expect(applySignOff("  Thanks  ", null)).toBe("Thanks");
    const out = applySignOff("a".repeat(100), "— Team", 50);
    expect(out.length).toBeLessThanOrEqual(50);
    expect(out.endsWith("— Team")).toBe(true);
  });
});

describe("devanagariShare: a hint for the script a review is written in", () => {
  it("is high for Hindi in Devanagari and zero for English or Hinglish", () => {
    expect(devanagariShare("बहुत अच्छी सेवा")).toBeGreaterThan(0.9);
    expect(devanagariShare("Great service")).toBe(0);
    expect(devanagariShare("bahut accha kaam")).toBe(0);
    expect(devanagariShare("")).toBe(0);
  });
});

describe("reply variety: the same reply twice is caught", () => {
  const a = "Thank you so much, Asha! We are delighted you enjoyed the sweets and we look forward to welcoming you again soon.";

  it("scores a copy at 1, a different reply low, and a short one as not comparable", () => {
    expect(replySimilarity(a, a)).toBe(1);
    expect(replySimilarity(a, "Glad the pharmacist could help with your prescription. Please visit whenever you need advice.")).toBeLessThan(0.2);
    expect(replySimilarity("Thank you!", "Thank you!")).toBe(0);
  });

  it("ignores the sign-off and the reviewer's name, which are the same by design", () => {
    const signOff = "— Team Sharma Medical Store";
    const first = `Thank you Asha, your kind words about our quick service made our day. ${signOff}`;
    const second = `Thank you Ravi, your kind words about our quick service made our day. ${signOff}`;
    // Without the removals the sign-off alone would add shared word pairs; with them only the wording counts.
    expect(findTooSimilar(second, [first], { signOff, reviewerName: "Ravi" })).toBe(first);
    const unrelated = `Delighted the cake reached you fresh for the party, do order again for the next festival. ${signOff}`;
    expect(findTooSimilar(unrelated, [first], { signOff })).toBeNull();
  });

  it("returns the first earlier reply that is too close, or null with none", () => {
    expect(findTooSimilar(a, [])).toBeNull();
    expect(findTooSimilar(a, ["Something quite different about opening hours and parking near the shop gate."])).toBeNull();
    expect(findTooSimilar(a, ["x y z", a])).toBe(a);
  });
});
