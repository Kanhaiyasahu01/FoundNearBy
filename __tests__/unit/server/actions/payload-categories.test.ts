import {
  displayFieldValue,
  GBP_DETECTABLE_FIELDS,
  parseCategoryValue,
  parseFieldValue,
  toLocationPatch,
} from "@/server/actions/payload";

const raw = JSON.stringify({
  primary: { id: "categories/gcid:pharmacy", name: "Pharmacy" },
  additional: [
    { id: "categories/gcid:medical_center", name: "Medical centre" },
    { id: "categories/gcid:medical_center", name: "Medical centre" },
    { id: "categories/gcid:pharmacy", name: "Pharmacy" },
  ],
});

describe("categories action value", () => {
  it("drops duplicates and never repeats the primary among the additional ones", () => {
    const parsed = parseCategoryValue(raw);
    expect(parsed?.additional.map((c) => c.id)).toEqual(["categories/gcid:medical_center"]);
  });

  it("rejects malformed ids, a missing primary, and more than nine additional categories", () => {
    expect(parseCategoryValue("nope")).toBeNull();
    expect(parseCategoryValue(JSON.stringify({ additional: [] }))).toBeNull();
    expect(
      parseCategoryValue(
        JSON.stringify({ primary: { id: "pharmacy", name: "x" }, additional: [] })
      )
    ).toBeNull();
    expect(
      parseCategoryValue(
        JSON.stringify({
          primary: { id: "categories/gcid:a", name: "A" },
          additional: Array.from({ length: 10 }, (_, i) => ({
            id: `categories/gcid:x${i}`,
            name: "X",
          })),
        })
      )
    ).toBeNull();
    expect(parseFieldValue("categories", "nope").ok).toBe(false);
  });

  it("maps an approved value to the whole-block patch Google needs", () => {
    const value = parseFieldValue("categories", raw);
    expect(value.ok).toBe(true);
    if (!value.ok) return;
    expect(toLocationPatch({ field: "categories", value: value.value })).toEqual({
      categories: {
        primaryId: "categories/gcid:pharmacy",
        additionalIds: ["categories/gcid:medical_center"],
      },
    });
  });

  it("shows the owner names, not ids", () => {
    expect(displayFieldValue("categories", raw)).toBe(
      "Main: Pharmacy\nAlso: Medical centre"
    );
  });

  it("is excluded from the fields detection checks", () => {
    expect(GBP_DETECTABLE_FIELDS).not.toContain("categories");
    expect(GBP_DETECTABLE_FIELDS).toContain("hours");
  });
});
