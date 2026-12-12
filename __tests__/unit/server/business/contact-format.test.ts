import { normalizePhone, normalizeWebsite } from "@/server/business/contact-format";

describe("normalizePhone", () => {
  it("normalises Indian mobiles to E.164", () => {
    expect(normalizePhone("98765 43210")).toBe("+919876543210");
    expect(normalizePhone("+91-98765-43210")).toBe("+919876543210");
    expect(normalizePhone("09876543210")).toBe("+919876543210");
  });

  it("returns null for empty or invalid input", () => {
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("0123456789")).toBeNull();
  });
});

describe("normalizeWebsite", () => {
  it("adds https when the owner omits a scheme", () => {
    expect(normalizeWebsite("mysalon.in")).toBe("https://mysalon.in/");
  });

  it("rejects values that are not http(s) hostnames", () => {
    expect(normalizeWebsite("")).toBeNull();
    expect(normalizeWebsite("hello")).toBeNull();
    expect(normalizeWebsite("ftp://files.example.com")).toBeNull();
  });
});
