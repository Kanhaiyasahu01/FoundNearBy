import { suggestionIdempotencyKey } from "@/server/actions/store";

const base = { field: "phone" as const, value: "+911", current: "+912" };

describe("suggestionIdempotencyKey", () => {
  it("is stable for the same change and never embeds raw values", () => {
    const key = suggestionIdempotencyKey("biz1", "sandbox:locations/1", base);
    expect(key).toBe(suggestionIdempotencyKey("biz1", "sandbox:locations/1", base));
    expect(key).not.toContain("+911");
  });

  it("differs per business, listing, field, target value and observed value", () => {
    const key = suggestionIdempotencyKey("biz1", "sandbox:locations/1", base);
    const others = [
      suggestionIdempotencyKey("biz2", "sandbox:locations/1", base),
      suggestionIdempotencyKey("biz1", "sandbox:locations/2", base),
      suggestionIdempotencyKey("biz1", "sandbox:locations/1", { ...base, field: "website" }),
      suggestionIdempotencyKey("biz1", "sandbox:locations/1", { ...base, value: "+913" }),
      suggestionIdempotencyKey("biz1", "sandbox:locations/1", { ...base, current: null }),
    ];
    for (const other of others) expect(other).not.toBe(key);
  });
});
