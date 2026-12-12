/**
 * @jest-environment node
 */
import { enquiryFormSchema } from "@/server/enquiries/payload";

describe("enquiryFormSchema", () => {
  it("normalises an Indian phone and requires consent", () => {
    const parsed = enquiryFormSchema.safeParse({
      name: "Priya",
      phone: "98765 43210",
      message: "Need a haircut",
      serviceName: "Haircut",
      consent: "on",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.phone).toBe("+919876543210");
      expect(parsed.data.consent).toBe(true);
    }
  });

  it("rejects missing consent", () => {
    const parsed = enquiryFormSchema.safeParse({
      name: "Priya",
      phone: "9876543210",
      consent: false,
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects a short name and bad phone", () => {
    expect(
      enquiryFormSchema.safeParse({
        name: "P",
        phone: "123",
        consent: "on",
      }).success
    ).toBe(false);
  });
});
