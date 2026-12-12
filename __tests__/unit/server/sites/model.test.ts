import { TEMPLATE_IDS, TEMPLATES, checkedContent, isTemplateId, siteContentSchema, slugFor, templateContent } from "@/server/sites/model";

const facts = { businessName: "24 Seven Pharmacy", category: "Pharmacy", city: "Bilaspur", services: ["Home delivery"] };

describe("website templates", () => {
  it("describes every template once", () => {
    expect(Object.keys(TEMPLATES)).toEqual([...TEMPLATE_IDS]);
    expect(isTemplateId("sky")).toBe(true);
    expect(isTemplateId("neon")).toBe(false);
  });
});

describe("website words", () => {
  it("writes valid words from facts alone", () => {
    const content = templateContent(facts);
    expect(siteContentSchema.parse(content)).toEqual(content);
    expect(content.subheadline).toContain("Bilaspur");
    expect(content.services).toEqual([{ name: "Home delivery", description: "" }]);
  });

  it("drops invented claims and services, and keeps the honest fields", () => {
    const content = checkedContent(
      {
        headline: "The best pharmacy",
        subheadline: "Medicines and friendly advice at 24 Seven Pharmacy.",
        about: "Serving families for 20 years.",
        services: [
          { name: "home delivery", description: "We bring your order to your door." },
          { name: "Surgery", description: "Made up." },
        ],
      },
      facts,
      "general"
    );
    expect(content.headline).toBe("24 Seven Pharmacy");
    expect(content.subheadline).toBe("Medicines and friendly advice at 24 Seven Pharmacy.");
    expect(content.about).toBe(templateContent(facts).about);
    expect(content.services).toEqual([{ name: "Home delivery", description: "We bring your order to your door." }]);
  });

  it("makes a readable address that differs between two shops of one name", () => {
    expect(slugFor("Sahu Medical Store, Jogipur!", "cmabc123XYZ789")).toBe("sahu-medical-store-jogipur-xyz789");
    expect(slugFor("साहू", "cm000001")).toBe("business-000001");
  });
});
