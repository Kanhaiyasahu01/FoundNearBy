import { OWNER_TEXT_MAX, vetOwnerText } from "@/server/gbp-agent/owner-text-model";

describe("vetOwnerText: a drafted reply the owner will see", () => {
  it("keeps a plain, warm text and trims it", () => {
    expect(vetOwnerText("reply_template", "  Thank you for the kind words. We hope to see you again soon.  ")).toBe(
      "Thank you for the kind words. We hope to see you again soon."
    );
    expect(vetOwnerText("enquiry_reply", "Hi Asha, thanks for writing to us.\n\n\n\nWe will confirm shortly.")).toBe(
      "Hi Asha, thanks for writing to us.\n\nWe will confirm shortly."
    );
  });

  it("drops empty text and text over the kind's limit", () => {
    expect(vetOwnerText("reply_template", "   ")).toBeNull();
    expect(vetOwnerText("reply_template", "a".repeat(OWNER_TEXT_MAX.reply_template + 1))).toBeNull();
    expect(vetOwnerText("reply_template", "a".repeat(OWNER_TEXT_MAX.reply_template))).not.toBeNull();
    expect(vetOwnerText("enquiry_reply", "a".repeat(OWNER_TEXT_MAX.enquiry_reply + 1))).toBeNull();
  });

  it("drops anything with a link, email, phone number, price or promise, so the owner writes those", () => {
    for (const bad of [
      "Visit www.shop.in for more",
      "See https://shop.example/offer",
      "Write to me at asha@shop.in",
      "Call 98765 43210 now",
      "Only ₹499 today",
      "Rs 200 only",
      "Get 20% off",
      "It is free for you",
      "We are the best in town",
      "We guarantee a result",
    ]) {
      expect(vetOwnerText("enquiry_reply", bad)).toBeNull();
    }
  });
});
