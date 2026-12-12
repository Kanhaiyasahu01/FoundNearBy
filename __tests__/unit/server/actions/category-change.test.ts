import { buildCategoryProposal } from "@/server/actions/category-change";
import type { GbpCategorySet } from "@/server/channels/gbp/types";

const set: GbpCategorySet = {
  primary: { id: "categories/gcid:pharmacy", displayName: "Pharmacy" },
  additional: [{ id: "categories/gcid:medical_center", displayName: "Medical centre" }],
};

describe("buildCategoryProposal", () => {
  it("adds one extra category and keeps the primary from Google, not the request", () => {
    const result = buildCategoryProposal(set, {
      kind: "add",
      id: "categories/gcid:medical_supply_store",
      name: "Medical supply store",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.primary.id).toBe("categories/gcid:pharmacy");
    expect(result.value.additional.map((c) => c.id)).toEqual([
      "categories/gcid:medical_center",
      "categories/gcid:medical_supply_store",
    ]);
    // `current` is what the owner saw, used later to detect a stale write.
    expect(result.current.additional.map((c) => c.id)).toEqual(["categories/gcid:medical_center"]);
  });

  it("removes one extra category", () => {
    const result = buildCategoryProposal(set, { kind: "remove", id: "categories/gcid:medical_center" });
    expect(result.ok && result.value.additional).toEqual([]);
  });

  it("refuses to add the primary or a duplicate, to remove the primary, or to remove a missing one", () => {
    expect(
      buildCategoryProposal(set, { kind: "add", id: "categories/gcid:pharmacy", name: "Pharmacy" }).ok
    ).toBe(false);
    expect(
      buildCategoryProposal(set, { kind: "add", id: "categories/gcid:medical_center", name: "x" }).ok
    ).toBe(false);
    expect(buildCategoryProposal(set, { kind: "remove", id: "categories/gcid:pharmacy" }).ok).toBe(false);
    expect(buildCategoryProposal(set, { kind: "remove", id: "categories/gcid:nope" }).ok).toBe(false);
  });

  it("refuses a tenth extra category, a malformed id, and a listing with no primary", () => {
    const full: GbpCategorySet = {
      primary: set.primary,
      additional: Array.from({ length: 9 }, (_, i) => ({
        id: `categories/gcid:x${i}`,
        displayName: `X${i}`,
      })),
    };
    expect(buildCategoryProposal(full, { kind: "add", id: "categories/gcid:y", name: "Y" }).ok).toBe(false);
    expect(buildCategoryProposal(set, { kind: "add", id: "bad id", name: "Y" }).ok).toBe(false);
    expect(
      buildCategoryProposal({ primary: null, additional: [] }, { kind: "add", id: "categories/gcid:y", name: "Y" }).ok
    ).toBe(false);
  });
});
