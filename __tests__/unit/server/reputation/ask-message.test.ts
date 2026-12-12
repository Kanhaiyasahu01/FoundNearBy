import { buildAskMessage, normalizePhoneForLink, smsLink, whatsappLink } from "@/server/reputation/ask-message";

const link = "https://app.example/r/abc123";

describe("buildAskMessage", () => {
  it("greets by name when given, and asks for no particular rating and offers nothing", () => {
    const named = buildAskMessage({ businessName: "Green Leaf Center", customerName: "Asha", link, language: "en" });
    expect(named).toBe(`Hi Asha, thank you for visiting Green Leaf Center. If you have a minute, please share your experience on Google: ${link}`);
    expect(named).not.toMatch(/discount|free|offer|5 star|five star/i);
  });

  it("works without a name, and in Hindi", () => {
    expect(buildAskMessage({ businessName: "Green Leaf Center", link, language: "en" }).startsWith("Hi, thank you")).toBe(true);
    const hindi = buildAskMessage({ businessName: "Green Leaf Center", customerName: "आशा", link, language: "hi" });
    expect(hindi.startsWith("नमस्ते आशा,")).toBe(true);
    expect(hindi.endsWith(link)).toBe(true);
  });

  it("tidies a long or messy name instead of passing it through", () => {
    const message = buildAskMessage({ businessName: "A", customerName: `  Asha   ${"x".repeat(200)} `, link, language: "en" });
    expect(message.length).toBeLessThan(300);
    expect(message).not.toContain("  ");
  });
});

describe("normalizePhoneForLink", () => {
  it("takes a 10-digit number as Indian, drops a leading 0, and keeps another country code", () => {
    expect(normalizePhoneForLink("98765 43210")).toBe("919876543210");
    expect(normalizePhoneForLink("098765-43210")).toBe("919876543210");
    expect(normalizePhoneForLink("+91 98765 43210")).toBe("919876543210");
    expect(normalizePhoneForLink("+44 20 7946 0958")).toBe("442079460958");
  });

  it("refuses what is not a number", () => {
    expect(normalizePhoneForLink("")).toBeNull();
    expect(normalizePhoneForLink("abc")).toBeNull();
    expect(normalizePhoneForLink("12345")).toBeNull();
    expect(normalizePhoneForLink("1".repeat(20))).toBeNull();
  });
});

describe("links", () => {
  it("fills the message into WhatsApp (with or without a number) and SMS", () => {
    expect(whatsappLink("919876543210", "Hi & bye")).toBe("https://wa.me/919876543210?text=Hi%20%26%20bye");
    expect(whatsappLink(null, "Hi")).toBe("https://wa.me/?text=Hi");
    expect(smsLink("919876543210", "Hi there")).toBe("sms:+919876543210?body=Hi%20there");
  });
});
