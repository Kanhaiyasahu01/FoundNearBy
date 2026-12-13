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
  it("refuses a Razorpay return that is badly signed when Razorpay does not confirm the payment", async () => {
    const realFetch = globalThis.fetch;
    // Razorpay says this payment was never captured.
    globalThis.fetch = jest.fn(async () => Response.json({ status: "failed", invoice_id: null })) as unknown as typeof fetch;
    try {
      const params = new URLSearchParams({
        razorpay_payment_id: "pay_1",
        razorpay_subscription_id: "sub_1",
        razorpay_signature: hmac("pay_1|sub_1", "someone-else"),
      });
      await expect(getPaymentProvider(razorpay)!.confirmReturn(params, "org")).resolves.toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("refuses a payment that Razorpay ties to a different subscription", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = jest.fn(async (url: string | URL | Request) =>
      Response.json(String(url).includes("payments/") ? { status: "captured", invoice_id: "inv_1" } : { subscription_id: "sub_other" }),
    ) as unknown as typeof fetch;
    try {
      const params = new URLSearchParams({ razorpay_payment_id: "pay_1", razorpay_subscription_id: "sub_1", razorpay_signature: "bad" });
      await expect(getPaymentProvider(razorpay)!.confirmReturn(params, "org")).resolves.toBeNull();
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("accepts a return whose popup signature does not verify when Razorpay confirms the payment is this subscription's", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("payments/")) return Response.json({ status: "captured", invoice_id: "inv_1" });
      if (u.includes("invoices/")) return Response.json({ subscription_id: "sub_1" });
      return Response.json({ id: "sub_1", status: "active", notes: { organizationId: "org" } });
    }) as unknown as typeof fetch;
    try {
      const params = new URLSearchParams({ razorpay_payment_id: "pay_1", razorpay_subscription_id: "sub_1", razorpay_signature: "bad" });
      await expect(getPaymentProvider(razorpay)!.confirmReturn(params, "org")).resolves.toMatchObject({ subscriptionId: "sub_1", status: "active" });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("activates a signed Razorpay return even while Razorpay still reports the subscription as created", async () => {
    const fetchMock = jest.fn(async () => Response.json({ id: "sub_1", status: "created", notes: { organizationId: "org" } }));
    const realFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    jest.useFakeTimers();
    try {
      const params = new URLSearchParams({
        razorpay_payment_id: "pay_1",
        razorpay_subscription_id: "sub_1",
        razorpay_signature: hmac("pay_1|sub_1", "secret"),
      });
      const pending = getPaymentProvider(razorpay)!.confirmReturn(params, "org");
      await jest.runAllTimersAsync();
      await expect(pending).resolves.toMatchObject({ subscriptionId: "sub_1", status: "active" });
    } finally {
      jest.useRealTimers();
      globalThis.fetch = realFetch;
    }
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
