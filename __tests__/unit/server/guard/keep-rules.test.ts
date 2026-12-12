import { isKeepableField, keepValueFor } from "@/server/guard/keep-rules";
import { GUARD_FIELDS } from "@/server/guard/snapshot";

describe("isKeepableField", () => {
  it("offers Keep only for phone, website and description", () => {
    expect(GUARD_FIELDS.filter(isKeepableField)).toEqual(["phone", "website", "description"]);
  });
});

describe("keepValueFor", () => {
  it("normalises a phone number like the profile form does", () => {
    expect(keepValueFor("phone", "098765 43210")).toEqual({
      ok: true,
      field: "phone",
      value: "+919876543210",
    });
  });

  it("normalises a website", () => {
    const result = keepValueFor("website", "sharma.example");
    expect(result.ok && result.value).toBe("https://sharma.example/");
  });

  it("keeps a description as written (tidied)", () => {
    const result = keepValueFor("description", "  Family   salon since 2012. ");
    expect(result).toEqual({
      ok: true,
      field: "description",
      value: "Family   salon since 2012.",
    });
  });

  it("refuses a change that emptied the field, so keeping can never blank the profile", () => {
    for (const field of ["phone", "website", "description"] as const) {
      expect(keepValueFor(field, null).ok).toBe(false);
      expect(keepValueFor(field, "   ").ok).toBe(false);
    }
  });

  it("refuses a value that would not pass the profile's own checks", () => {
    expect(keepValueFor("phone", "12").ok).toBe(false);
    expect(keepValueFor("website", "not a site").ok).toBe(false);
  });

  it("refuses a description longer than the profile allows, instead of cutting it short", () => {
    const long = "x".repeat(601);
    const result = keepValueFor("description", long);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/600/);
    expect(keepValueFor("description", "x".repeat(600)).ok).toBe(true);
  });

  it("cannot keep name, address, hours, categories or services", () => {
    for (const field of ["title", "address", "hours", "categories", "services"] as const) {
      const result = keepValueFor(field, "anything");
      expect(result.ok).toBe(false);
    }
  });
});
