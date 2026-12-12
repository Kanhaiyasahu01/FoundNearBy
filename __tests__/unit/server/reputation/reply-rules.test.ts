import {
  AUTO_MIN_STARS,
  buildStoredRules,
  parseReviewReplyRules,
  replySourceOf,
  ruleForStars,
  sendsWithoutTap,
  sourceMatchesRule,
  STARS,
  TONE_MAX,
  type StarRule,
  withHighStarsAuto,
} from "@/server/reputation/reply-rules";

const NOW = new Date("2026-11-19T10:00:00.000Z");
const rule = (mode: StarRule["mode"], extra: Partial<StarRule> = {}): StarRule => ({
  mode,
  templateId: null,
  tone: null,
  ...extra,
});

describe("with nothing saved, the rules mirror the old review autopilot switch", () => {
  it("everything needs approval when the old switch is off", () => {
    const rules = parseReviewReplyRules(null, false);
    expect(STARS.map((s) => rules.stars[s].mode)).toEqual(Array(5).fill("AI_APPROVAL"));
    expect(rules.updatedAt).toBeNull();
  });

  it("4 and 5 stars are automatic when the old switch is on, 1 to 3 still need approval", () => {
    const rules = parseReviewReplyRules(undefined, true);
    expect(STARS.map((s) => rules.stars[s].mode)).toEqual([
      "AI_APPROVAL",
      "AI_APPROVAL",
      "AI_APPROVAL",
      "AI_AUTO",
      "AI_AUTO",
    ]);
  });

  it("treats unreadable stored data the same way, never as permission", () => {
    expect(parseReviewReplyRules("junk", false).stars[5].mode).toBe("AI_APPROVAL");
    expect(parseReviewReplyRules({ updatedAt: "x", stars: {} }, false).updatedAt).toBeNull();
  });
});

describe("saved rules", () => {
  it("round-trip what the owner chose for 4 and 5 stars", () => {
    const stored = buildStoredRules(
      {
        5: rule("AI_AUTO", { tone: "warm and short" }),
        4: rule("TEMPLATE", { templateId: "tpl_1" }),
      },
      NOW
    );
    const rules = parseReviewReplyRules(stored, false);
    expect(rules.updatedAt).toEqual(NOW);
    expect(rules.stars[5]).toEqual({ mode: "AI_AUTO", templateId: null, tone: "warm and short" });
    expect(rules.stars[4]).toEqual({ mode: "TEMPLATE", templateId: "tpl_1", tone: null });
    // Stars not mentioned default to approval.
    expect(rules.stars[1].mode).toBe("AI_APPROVAL");
  });

  it("can never make 1 to 3 stars automatic or ignored, whatever is stored", () => {
    const stored = buildStoredRules(
      { 1: rule("AI_AUTO"), 2: rule("IGNORE"), 3: rule("AI_AUTO") },
      NOW
    );
    const rules = parseReviewReplyRules(stored, true);
    expect(rules.stars[1].mode).toBe("AI_APPROVAL");
    expect(rules.stars[2].mode).toBe("AI_APPROVAL");
    expect(rules.stars[3].mode).toBe("AI_APPROVAL");
    // A hand-edited database row is held to the same limits when read.
    const handEdited = {
      updatedAt: NOW.toISOString(),
      stars: { "1": { mode: "AI_AUTO" }, "2": { mode: "IGNORE" } },
    };
    const read = parseReviewReplyRules(handEdited, false);
    expect(read.stars[1].mode).toBe("AI_APPROVAL");
    expect(read.stars[2].mode).toBe("AI_APPROVAL");
  });

  it("allows ignoring only 4 and 5 stars", () => {
    const rules = parseReviewReplyRules(
      buildStoredRules({ 4: rule("IGNORE"), 5: rule("IGNORE") }, NOW),
      false
    );
    expect(rules.stars[4].mode).toBe("IGNORE");
    expect(rules.stars[5].mode).toBe("IGNORE");
  });

  it("falls back to approval for a template rule that names no template", () => {
    const rules = parseReviewReplyRules(buildStoredRules({ 5: rule("TEMPLATE") }, NOW), false);
    expect(rules.stars[5].mode).toBe("AI_APPROVAL");
  });

  it("tidies a tone note to one short line, and drops a blank one", () => {
    const long = "x".repeat(TONE_MAX + 50);
    const stored = buildStoredRules(
      {
        5: rule("AI_APPROVAL", { tone: "  warm,\n  short   please " }),
        4: rule("AI_APPROVAL", { tone: long }),
        3: rule("AI_APPROVAL", { tone: "   " }),
      },
      NOW
    );
    const rules = parseReviewReplyRules(stored, false);
    expect(rules.stars[5].tone).toBe("warm, short please");
    expect(rules.stars[4].tone).toHaveLength(TONE_MAX);
    expect(rules.stars[3].tone).toBeNull();
  });
});

describe("ruleForStars and sendsWithoutTap", () => {
  const rules = parseReviewReplyRules(
    buildStoredRules({ 5: rule("AI_AUTO"), 4: rule("TEMPLATE", { templateId: "t" }) }, NOW),
    false
  );

  it("gives an unrated or odd rating the safe default", () => {
    for (const odd of [null, undefined, 0, 6, 3.5, Number.NaN]) {
      expect(ruleForStars(rules, odd).mode).toBe("AI_APPROVAL");
    }
  });

  it("sends 4 and 5 stars without a tap only for AI automatic and template", () => {
    expect(sendsWithoutTap(rule("AI_AUTO"), 5)).toBe(true);
    expect(sendsWithoutTap(rule("TEMPLATE", { templateId: "t" }), 4)).toBe(true);
    expect(sendsWithoutTap(rule("AI_APPROVAL"), 5)).toBe(false);
    expect(sendsWithoutTap(rule("IGNORE"), 5)).toBe(false);
  });

  it(`never sends below ${AUTO_MIN_STARS} stars without a tap, even for a rule object that says so`, () => {
    for (const stars of [1, 2, 3, null]) {
      expect(sendsWithoutTap(rule("AI_AUTO"), stars)).toBe(false);
      expect(sendsWithoutTap(rule("TEMPLATE", { templateId: "t" }), stars)).toBe(false);
    }
  });
});

describe("where the reply text came from", () => {
  it("counts an old agent draft as AI and anything else old as a stub, never as the owner's template", () => {
    expect(replySourceOf({ proposedBy: "agent" })).toBe("ai");
    expect(replySourceOf({ proposedBy: "owner" })).toBe("stub");
    expect(replySourceOf({ proposedBy: "owner", replySource: "template" })).toBe("template");
  });

  it("matches AI automatic to an AI draft and template mode to the template only", () => {
    expect(sourceMatchesRule(rule("AI_AUTO"), "ai")).toBe(true);
    expect(sourceMatchesRule(rule("AI_AUTO"), "stub")).toBe(false);
    expect(sourceMatchesRule(rule("AI_AUTO"), "template")).toBe(false);
    expect(sourceMatchesRule(rule("TEMPLATE", { templateId: "t" }), "template")).toBe(true);
    expect(sourceMatchesRule(rule("TEMPLATE", { templateId: "t" }), "ai")).toBe(false);
    expect(sourceMatchesRule(rule("AI_APPROVAL"), "ai")).toBe(false);
  });
});

describe("withHighStarsAuto: the review replies switch", () => {
  const now = new Date("2026-12-12T00:00:00Z");
  const modes = (stored: ReturnType<typeof withHighStarsAuto>) => [1, 2, 3, 4, 5].map((s) => stored.stars[s].mode);

  it("moves only 4 and 5 stars and keeps tone notes", () => {
    const rules = parseReviewReplyRules(null, false);
    rules.stars[5] = { ...rules.stars[5], tone: "warm" };
    const on = withHighStarsAuto(rules, true, now);
    expect(modes(on)).toEqual(["AI_APPROVAL", "AI_APPROVAL", "AI_APPROVAL", "AI_AUTO", "AI_AUTO"]);
    expect(on.stars[5].tone).toBe("warm");
    expect(modes(withHighStarsAuto(parseReviewReplyRules(on, false), false, now))).toEqual(Array(5).fill("AI_APPROVAL"));
  });
});
