import { checkDraftedDescription } from "@/server/guardrails/drafted-description";

describe("checkDraftedDescription (text an AI wrote)", () => {
  it("passes a plain factual sentence", () => {
    expect(
      checkDraftedDescription("Replacement of missing teeth with dental implants.", "general")
    ).toEqual({ ok: true, text: "Replacement of missing teeth with dental implants." });
  });

  it("is at least as strict as owner text: length, links, emails and hashtags", () => {
    expect(checkDraftedDescription("x".repeat(251), "general").ok).toBe(false);
    expect(checkDraftedDescription("See www.clinic.example for more", "general").ok).toBe(false);
    expect(checkDraftedDescription("Write to hello@clinic.example", "general").ok).toBe(false);
    expect(checkDraftedDescription("Great #smile", "general").ok).toBe(false);
  });

  it("refuses any price or currency the owner never gave", () => {
    for (const text of [
      "Root canal from ₹2,500.",
      "Haircut for Rs. 300.",
      "Facial at 500 INR.",
      "Consultation for 200 rupees.",
      "Parking costs $5 per hour.",
      "Plans starting at 999.",
      "Service at 400 per visit.",
    ]) {
      expect(checkDraftedDescription(text, "general").ok).toBe(false);
    }
  });

  it("refuses percentages and discounts", () => {
    expect(checkDraftedDescription("Get 20% off on all cuts.", "general").ok).toBe(false);
    expect(checkDraftedDescription("Fifty percent cheaper than others.", "general").ok).toBe(false);
  });

  it("refuses awards, rankings, certifications, experience and guarantees", () => {
    for (const text of [
      "The best dental clinic in Pune.",
      "Award-winning hair studio.",
      "Our certified specialists treat you.",
      "A guaranteed result every time.",
      "Over 20 years of experience.",
      "Trusted since 2012.",
      "Leading provider of braces.",
      "No. 1 salon in the city.",
    ]) {
      expect(checkDraftedDescription(text, "general").ok).toBe(false);
    }
  });

  it("does not mistake ordinary words for claims", () => {
    expect(
      checkDraftedDescription("Gentle cleaning and polishing of teeth, about 45 minutes.", "general").ok
    ).toBe(true);
    expect(checkDraftedDescription("Walk-ins welcome during opening hours.", "general").ok).toBe(true);
  });

  it("still applies the category pack: a healthcare draft cannot claim a cure", () => {
    const blocked = checkDraftedDescription("This treatment cures gum disease.", "healthcare");
    expect(blocked.ok).toBe(false);
    expect(checkDraftedDescription("Treatment for gum disease.", "healthcare").ok).toBe(true);
  });
});
