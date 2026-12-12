import { runReplyGuardrails } from "@/server/guardrails/reply";
import { hasPlaceholder, withoutPlaceholderSentences } from "@/server/guardrails/placeholders";

describe("reply placeholders", () => {
  it.each(["Call us at [Phone Number].", "Hi {{name}}, thanks.", "Email <your email> today."])("finds %s", (text) => {
    expect(hasPlaceholder(text)).toBe(true);
  });

  it("drops only the sentence with the blank", () => {
    expect(withoutPlaceholderSentences("Sorry about the wait. Please call us at [Phone Number] to talk.")).toBe("Sorry about the wait.");
    expect(withoutPlaceholderSentences("Thank you (really).")).toBe("Thank you (really).");
  });

  it("blocks a reply that still has one", () => {
    const result = runReplyGuardrails({ text: "Call us at [Phone Number].", pack: "general" });
    expect(result.violations.map((v) => v.ruleId)).toContain("reply.placeholder");
    expect(result.ok).toBe(false);
  });
});
