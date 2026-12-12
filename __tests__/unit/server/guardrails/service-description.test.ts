import { checkServiceDescription } from "@/server/guardrails/service-description";

describe("checkServiceDescription", () => {
  it("passes a plain factual description and tidies the spacing", () => {
    expect(checkServiceDescription("  Haircut   and  finish for men. ", "general")).toEqual({
      ok: true,
      text: "Haircut and finish for men.",
    });
  });

  it("treats a blank description as fine (it is optional)", () => {
    expect(checkServiceDescription("   ", "general")).toEqual({ ok: true, text: "" });
    expect(checkServiceDescription("", "healthcare")).toEqual({ ok: true, text: "" });
  });

  it("allows exactly 250 characters and refuses 251", () => {
    expect(checkServiceDescription("a".repeat(250), "general").ok).toBe(true);
    expect(checkServiceDescription("a".repeat(251), "general")).toEqual({
      ok: false,
      error: "Keep it under 250 characters.",
    });
  });

  it("refuses links, email addresses and hashtags", () => {
    for (const text of [
      "Book at https://example.com now",
      "Visit www.example.com",
      "More at salon.in",
      "Write to hello@salon.example",
      "Great #haircut for you",
    ]) {
      expect(checkServiceDescription(text, "general").ok).toBe(false);
    }
  });

  it("does not mistake ordinary words or numbers for links", () => {
    expect(checkServiceDescription("Takes 45 minutes. Walk-ins welcome.", "general").ok).toBe(true);
  });

  it("applies the healthcare pack: no cure, miracle or no-side-effect claims", () => {
    expect(checkServiceDescription("Our therapy cures back pain.", "healthcare").ok).toBe(false);
    expect(checkServiceDescription("A miracle treatment.", "healthcare").ok).toBe(false);
    expect(checkServiceDescription("Blood pressure checks and counselling.", "healthcare").ok).toBe(true);
  });

  it("applies the legal pack: no guaranteed outcomes", () => {
    expect(checkServiceDescription("We guarantee success in every case.", "legal").ok).toBe(false);
    expect(checkServiceDescription("Property document review.", "legal").ok).toBe(true);
  });

  it("does not apply category rules to a general business", () => {
    expect(checkServiceDescription("Our oil cures dry skin.", "general").ok).toBe(true);
  });
});
