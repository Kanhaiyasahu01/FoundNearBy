import { getHelpWhatsappUrl } from "@/server/support/help-link";

describe("getHelpWhatsappUrl", () => {
  it("hides the button when no number is configured", () => {
    expect(getHelpWhatsappUrl({})).toBeNull();
    expect(getHelpWhatsappUrl({ HELP_WHATSAPP_NUMBER: "abc" })).toBeNull();
    expect(getHelpWhatsappUrl({ HELP_WHATSAPP_NUMBER: "12345" })).toBeNull();
  });

  it("builds a wa.me link from digits only", () => {
    const url = getHelpWhatsappUrl({ HELP_WHATSAPP_NUMBER: "+91 98765-43210" });
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(url).not.toContain("+");
  });
});
