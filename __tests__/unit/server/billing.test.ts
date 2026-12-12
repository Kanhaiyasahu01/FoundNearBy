/** @jest-environment node */
import { createHmac } from "node:crypto";
import { isPaidStatus, stripeKey } from "@/server/billing/config";
import { isValidSignature } from "@/server/billing/stripe";

describe("billing rules", () => {
  it("accepts only Stripe test keys, so a real card can never be charged", () => {
    expect(stripeKey({ STRIPE_SECRET_KEY: "sk_test_abc123" })).toBe("sk_test_abc123");
    expect(stripeKey({ STRIPE_SECRET_KEY: "sk_live_abc123" })).toBeNull();
    expect(stripeKey({})).toBeNull();
  });

  it("treats a cancelled subscription as not paid", () => {
    expect(isPaidStatus("active")).toBe(true);
    expect(isPaidStatus("canceled")).toBe(false);
    expect(isPaidStatus(null)).toBe(false);
  });

  it("refuses a webhook that is forged or old", () => {
    const now = 1_800_000_000_000;
    const t = now / 1000;
    const sign = (payload: string, secret: string) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;
    expect(isValidSignature("{}", sign("{}", "whsec_a"), "whsec_a", now)).toBe(true);
    expect(isValidSignature("{}", sign("{}", "whsec_b"), "whsec_a", now)).toBe(false);
    expect(isValidSignature("{}", sign("{}", "whsec_a"), "whsec_a", now + 600_000)).toBe(false);
  });
});
