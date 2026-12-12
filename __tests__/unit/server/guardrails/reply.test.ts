import {
  assertReplyPassed,
  guardrailPackFor,
  packPromptNotes,
  ReplyGuardrailBlockedError,
  runReplyGuardrails,
  type GuardrailPack,
} from "@/server/guardrails";

const general: GuardrailPack = "general";

function ruleIds(
  text: string,
  pack: GuardrailPack,
  extra: { subject?: "reply" | "post"; reviewerName?: string | null } = {}
): string[] {
  return runReplyGuardrails({ text, pack, ...extra }).violations.map(
    (v) => v.ruleId
  );
}

describe("runReplyGuardrails", () => {
  it("blocks empty replies", () => {
    const result = runReplyGuardrails({ text: "   ", pack: general });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.ruleId === "reply.empty")).toBe(true);
  });

  it("blocks urls, emails, hashtags, and offer language", () => {
    expect(ruleIds("Thanks! See www.example.com", general)).toContain("reply.url");
    expect(ruleIds("Email us at hi@shop.in", general)).toContain("reply.email");
    expect(ruleIds("Thanks #blessed", general)).toContain("reply.hashtag");
    expect(ruleIds("Come back for 20% off next week", general)).toContain(
      "reply.offer"
    );
  });

  it("blocks duplicates against recent bodies", () => {
    const text = "Thank you for visiting our salon.";
    const result = runReplyGuardrails({
      text,
      pack: general,
      recentReplyBodies: [text],
    });
    expect(result.violations.some((v) => v.ruleId === "reply.duplicate")).toBe(
      true
    );
  });

  it("passes a clean thank-you reply", () => {
    const text =
      "Thank you for the kind words. We are glad you enjoyed your visit.";
    const result = runReplyGuardrails({ text, pack: general });
    expect(result.ok).toBe(true);
    expect(assertReplyPassed(result, text).text).toBe(text);
  });

  it("refuses assertReplyPassed for a different body or a failed result", () => {
    const text = "Thank you for visiting.";
    const result = runReplyGuardrails({ text, pack: general });
    expect(() => assertReplyPassed(result, "Different text")).toThrow(
      /does not match/
    );
    const blocked = runReplyGuardrails({
      text: "Visit https://x.com",
      pack: general,
    });
    expect(() => assertReplyPassed(blocked, "Visit https://x.com")).toThrow(
      ReplyGuardrailBlockedError
    );
  });
});

describe("guardrailPackFor", () => {
  it.each([
    ["Pharmacy", "healthcare"],
    ["Medical store", "healthcare"],
    ["Dental clinic", "healthcare"],
    ["Diagnostic laboratory", "healthcare"],
    ["Ayurvedic doctor", "healthcare"],
    ["Lawyer", "legal"],
    ["Law firm", "legal"],
    ["Advocate", "legal"],
    ["Notary public", "legal"],
    ["Restaurant", "general"],
    ["Hair salon", "general"],
    ["", "general"],
  ] as const)("maps %s to %s", (category, pack) => {
    expect(guardrailPackFor(category)).toBe(pack);
  });

  it("falls back to general when the category is missing", () => {
    expect(guardrailPackFor(null)).toBe("general");
    expect(guardrailPackFor(undefined)).toBe("general");
  });
});

describe("healthcare pack", () => {
  it("blocks replies that confirm a visit, treatment or prescription", () => {
    expect(ruleIds("Glad your prescription was filled quickly.", "healthcare")).toContain(
      "healthcare.relationship"
    );
    expect(ruleIds("Thank you for visiting, we treated you well.", "healthcare")).toContain(
      "healthcare.relationship"
    );
    expect(ruleIds("We hope your appointment went well.", "healthcare")).toContain(
      "healthcare.relationship"
    );
  });

  it("blocks replies that name a condition or symptom", () => {
    expect(ruleIds("Sorry to hear about your diabetes.", "healthcare")).toContain(
      "healthcare.condition"
    );
    expect(ruleIds("We hope the infection clears soon.", "healthcare")).toContain(
      "healthcare.condition"
    );
  });

  it("blocks naming the reviewer, but not generic Google names", () => {
    expect(
      ruleIds("Thank you Priya for the kind words.", "healthcare", {
        reviewerName: "Priya Sharma",
      })
    ).toContain("healthcare.reviewer-name");
    expect(
      ruleIds("Thank you for the kind words, user.", "healthcare", {
        reviewerName: "A Google user",
      })
    ).not.toContain("healthcare.reviewer-name");
  });

  it("does not match part of a longer word in the reviewer's name", () => {
    expect(
      ruleIds("We appreciate your feedback.", "healthcare", { reviewerName: "App" })
    ).not.toContain("healthcare.reviewer-name");
  });

  it("blocks cure claims in replies and posts", () => {
    expect(ruleIds("Our syrup cures cough in a day.", "healthcare")).toContain(
      "healthcare.cure-claim"
    );
    expect(
      ruleIds("Guaranteed relief with no side effects!", "healthcare", {
        subject: "post",
      })
    ).toContain("healthcare.cure-claim");
  });

  it("allows ordinary health-store posts and general thank-yous", () => {
    const post =
      "Monsoon is here. We have fresh stock of ORS, thermometers and first-aid kits, plus prescription medicines and home delivery.";
    expect(runReplyGuardrails({ text: post, pack: "healthcare", subject: "post" }).ok).toBe(
      true
    );
    const reply = "Thank you for the kind words. Please call us if there is anything we can do.";
    expect(runReplyGuardrails({ text: reply, pack: "healthcare" }).ok).toBe(true);
  });

  it("applies reply-only rules to replies, not posts", () => {
    const text = "Flu season tips: rest, fluids and a visit to your doctor if symptoms last.";
    expect(ruleIds(text, "healthcare", { subject: "post" })).toEqual([]);
    expect(ruleIds(text, "healthcare")).toEqual(
      expect.arrayContaining(["healthcare.relationship", "healthcare.condition"])
    );
  });
});

describe("legal pack", () => {
  it("blocks confirming a client or discussing their case", () => {
    expect(ruleIds("We are glad your case worked out.", "legal")).toContain(
      "legal.relationship"
    );
    expect(ruleIds("Thank you for being our client.", "legal")).toContain(
      "legal.relationship"
    );
  });

  it("blocks guaranteed outcomes in replies and posts", () => {
    expect(ruleIds("We guarantee success in every case.", "legal", { subject: "post" })).toContain(
      "legal.result-claim"
    );
    expect(ruleIds("We will win.", "legal")).toContain("legal.result-claim");
  });

  it("blocks naming the reviewer", () => {
    expect(
      ruleIds("Thank you Rahul.", "legal", { reviewerName: "Rahul K." })
    ).toContain("legal.reviewer-name");
  });

  it("passes a neutral thank-you", () => {
    expect(
      runReplyGuardrails({ text: "Thank you for the kind words.", pack: "legal" }).ok
    ).toBe(true);
  });
});

describe("general pack", () => {
  it("adds no category rules", () => {
    const text = "Thank you Priya! Glad your visit went well and your treatment is done.";
    expect(
      runReplyGuardrails({ text, pack: "general", reviewerName: "Priya" }).ok
    ).toBe(true);
  });
});

describe("packPromptNotes", () => {
  it("is empty for general and non-empty for category packs", () => {
    expect(packPromptNotes("general", "reply")).toEqual([]);
    expect(packPromptNotes("healthcare", "reply").join(" ")).toMatch(/patient/i);
    expect(packPromptNotes("healthcare", "post").join(" ")).toMatch(/cure/i);
    expect(packPromptNotes("legal", "reply").join(" ")).toMatch(/client/i);
    expect(packPromptNotes("legal", "post").join(" ")).toMatch(/guarantee/i);
  });
});
