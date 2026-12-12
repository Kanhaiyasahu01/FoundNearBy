/** @jest-environment node */
import { createHmac } from "node:crypto";
import { isPaidStatus } from "@/server/billing/config";
import { getPaymentProvider } from "@/server/billing/providers";
import { isValidStripeSignature } from "@/server/billing/providers/stripe";

const hmac = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("hex");
const razorpay = { RAZORPAY_KEY_ID: "rzp_test_abc", RAZORPAY_KEY_SECRET: "secret", RAZORPAY_WEBHOOK_SECRET: "hook" };

describe("choosing a payment gateway", () => {
  it("uses Razorpay by default and Stripe when asked", () => {
    expect(getPaymentProvider(razorpay)?.id).toBe("razorpay");
    expect(getPaymentProvider({ PAYMENT_PROVIDER: "stripe", STRIPE_SECRET_KEY: "sk_test_abc" })?.id).toBe("stripe");
    expect(getPaymentProvider({ PAYMENT_PROVIDER: "nope", ...razorpay })).toBeNull();
  });

  it("accepts only test keys, so real money can never move", () => {
    expect(getPaymentProvider({ ...razorpay, RAZORPAY_KEY_ID: "rzp_live_abc" })).toBeNull();
    expect(getPaymentProvider({ PAYMENT_PROVIDER: "stripe", STRIPE_SECRET_KEY: "sk_live_abc" })).toBeNull();
    expect(getPaymentProvider({})).toBeNull();
  });

  it("treats a cancelled subscription as not paid", () => {
    expect(isPaidStatus("active")).toBe(true);
    expect(isPaidStatus("canceled")).toBe(false);
    expect(isPaidStatus(null)).toBe(false);
  });
});

describe("forged payments", () => {
  it("refuses a Razorpay return that is not signed with our secret, without calling Razorpay", async () => {
    const params = new URLSearchParams({
      razorpay_payment_id: "pay_1",
      razorpay_subscription_id: "sub_1",
      razorpay_signature: hmac("pay_1|sub_1", "someone-else"),
    });
    await expect(getPaymentProvider(razorpay)!.confirmReturn(params, "org")).resolves.toBeNull();
  });

  it("reads a signed Razorpay webhook and refuses an unsigned one", () => {
    const body = JSON.stringify({ event: "subscription.cancelled", payload: { subscription: { entity: { id: "sub_1", status: "cancelled" } } } });
    const provider = getPaymentProvider(razorpay)!;
    expect(provider.readWebhook(body, new Headers({ "x-razorpay-signature": hmac(body, "hook") }))).toEqual({
      change: { subscriptionId: "sub_1", status: "canceled" },
    });
    expect(provider.readWebhook(body, new Headers())).toBeNull();
  });

  it("refuses a Stripe webhook that is forged or old", () => {
    const now = 1_800_000_000_000;
    const t = now / 1000;
    const sign = (secret: string) => `t=${t},v1=${hmac(`${t}.{}`, secret)}`;
    expect(isValidStripeSignature("{}", sign("a"), "a", now)).toBe(true);
    expect(isValidStripeSignature("{}", sign("b"), "a", now)).toBe(false);
    expect(isValidStripeSignature("{}", sign("a"), "a", now + 600_000)).toBe(false);
  });
});
