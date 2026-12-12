/**
 * @jest-environment node
 */
import {
  customerWhatsAppUrl,
  ownerReplyWhatsAppUrl,
  waMeDigits,
} from "@/server/enquiries/wa-link";

describe("wa-link", () => {
  it("builds a customer wa.me URL with encoded text", () => {
    const url = customerWhatsAppUrl("+919876543210", "Sharma Salon");
    expect(url).toBe(
      "https://wa.me/919876543210?text=" +
        encodeURIComponent("Hi Sharma Salon, I'd like to know more")
    );
  });

  it("returns null without a WhatsApp number", () => {
    expect(customerWhatsAppUrl(null, "X")).toBeNull();
    expect(customerWhatsAppUrl("", "X")).toBeNull();
  });

  it("builds an owner reply URL", () => {
    const url = ownerReplyWhatsAppUrl("+919811122233", "Priya", "Cafe");
    expect(url).toContain("wa.me/919811122233");
    expect(url).toContain(encodeURIComponent("Hi Priya, thanks for contacting Cafe"));
  });

  it("rejects implausible digit lengths", () => {
    expect(waMeDigits("+12")).toBeNull();
  });
});
