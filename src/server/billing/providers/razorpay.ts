import "server-only";

import type { BillingInterval, PaymentProvider, SubscriptionStatus } from "@/server/billing/providers/types";
import { isHmacSha256 } from "@/server/billing/providers/signature";
import { planById, yearlyPrice } from "@/server/pricing/plans";

/** Billing cycles a subscription runs for (Razorpay requires an end): five years either way. */
const CYCLES: Record<BillingInterval, number> = { month: 60, year: 5 };

type Subscription = { id: string; status: string; customer_id?: string | null; notes?: { organizationId?: string } };
type Plan = { id: string; notes?: { ref?: string } };

function statusOf(status: string): SubscriptionStatus {
  if (status === "authenticated" || status === "active") return "active";
  if (status === "pending") return "past_due";
  return status === "cancelled" ? "canceled" : "inactive";
}

/**
 * Razorpay subscriptions, paid in Razorpay's checkout popup on `/upgrade/pay`. Test keys only, so this
 * build can never take real money. Plans are found or created on first use, so nothing needs setting up
 * in the dashboard.
 */
export function razorpayProvider(env: Readonly<Record<string, string | undefined>>): PaymentProvider | null {
  const keyId = env.RAZORPAY_KEY_ID?.trim() ?? "";
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim() ?? "";
  if (!/^rzp_test_\w+$/.test(keyId) || !keySecret) return null;

  async function request<T>(method: "GET" | "POST", path: string, body?: object): Promise<T> {
    const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const result = (await response.json()) as T & { error?: { description?: string } };
    if (!response.ok) throw new Error(result.error?.description ?? `Razorpay answered ${response.status}`);
    return result;
  }

  const price = (interval: BillingInterval) => ({
    amount: interval === "year" ? yearlyPrice(planById("essentials").priceInr) : planById("essentials").priceInr,
    currency: "INR" as const,
  });

  async function planId(interval: BillingInterval): Promise<string> {
    const paise = price(interval).amount * 100;
    // The price is part of the reference, so changing it makes a new plan instead of reusing the old amount.
    const ref = `foundnearby-essentials-${interval}-${paise}`;
    const existing = await request<{ items: Plan[] }>("GET", "plans?count=100");
    const found = existing.items.find((plan) => plan.notes?.ref === ref);
    if (found) return found.id;
    const created = await request<Plan>("POST", "plans", {
      period: interval === "year" ? "yearly" : "monthly",
      interval: 1,
      item: { name: `FoundNearBy ${planById("essentials").name}`, amount: paise, currency: "INR" },
      notes: { ref },
    });
    return created.id;
  }

  const fetchSubscription = (id: string) => request<Subscription>("GET", `subscriptions/${id}`);
  const isSubscriptionId = (id: string) => /^sub_\w+$/.test(id);

  /** Authoritative check straight from Razorpay: the payment went through and is an invoice of this subscription. */
  async function paymentBelongsToSubscription(paymentId: string, subscriptionId: string): Promise<boolean> {
    if (!/^pay_\w+$/.test(paymentId)) return false;
    try {
      const payment = await request<{ status: string; invoice_id?: string | null }>("GET", `payments/${paymentId}`);
      if (!["captured", "authorized"].includes(payment.status) || !payment.invoice_id) return false;
      const invoice = await request<{ subscription_id?: string | null }>("GET", `invoices/${payment.invoice_id}`);
      return invoice.subscription_id === subscriptionId;
    } catch (error) {
      console.warn("billing: razorpay payment lookup failed", { message: error instanceof Error ? error.message : "unknown" });
      return false;
    }
  }

  return {
    id: "razorpay",
    price,
    testHint: "Test mode: use one of Razorpay's test cards, or UPI ID success@razorpay. No money moves.",
    manageLabel: "Cancel at the end of this period",

    async startCheckout({ organizationId, interval }) {
      const subscription = await request<Subscription>("POST", "subscriptions", {
        plan_id: await planId(interval),
        total_count: CYCLES[interval],
        notes: { organizationId },
      });
      return `/upgrade/pay?subscription=${subscription.id}`;
    },

    async widget(subscriptionId, organizationId) {
      if (!isSubscriptionId(subscriptionId)) return null;
      const subscription = await fetchSubscription(subscriptionId);
      if (subscription.notes?.organizationId !== organizationId || subscription.status !== "created") return null;
      return { keyId, subscriptionId };
    },

    async confirmReturn(params, organizationId) {
      const paymentId = params.get("razorpay_payment_id") ?? "";
      const subscriptionId = params.get("razorpay_subscription_id") ?? "";
      const signature = params.get("razorpay_signature") ?? "";
      if (!isSubscriptionId(subscriptionId)) {
        console.warn("billing: razorpay return rejected (invalid subscriptionId)");
        return null;
      }
      const validSignature =
        isHmacSha256(`${paymentId}|${subscriptionId}`, signature, keySecret) ||
        isHmacSha256(`${subscriptionId}|${paymentId}`, signature, keySecret);
      // The popup's signature is the fast proof. When it does not verify, ask Razorpay itself (with our secret)
      // whether this payment succeeded and belongs to this subscription; the URL alone is never trusted.
      if (!validSignature && !(await paymentBelongsToSubscription(paymentId, subscriptionId))) {
        console.warn("billing: razorpay return rejected (payment not confirmed by Razorpay)", { subscriptionId });
        return null;
      }
      let subscription = await fetchSubscription(subscriptionId);
      if (subscription.notes?.organizationId !== organizationId) {
        console.warn("billing: razorpay return rejected (organization mismatch)", { subscriptionId });
        return null;
      }
      // Razorpay can still say "created" for a moment after the popup reports success; give it a moment to catch up.
      for (let attempt = 0; attempt < 4 && subscription.status === "created"; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        subscription = await fetchSubscription(subscriptionId);
      }
      // The signature above proves this payment was made. A subscription that is still "created" is just
      // lagging, so count it as active; the webhook corrects it later if the payment is reversed.
      const status = subscription.status === "created" ? "active" : statusOf(subscription.status);
      return { subscriptionId, customerId: subscription.customer_id ?? null, status };
    },

    async manage({ subscriptionId }) {
      await request("POST", `subscriptions/${subscriptionId}/cancel`, { cancel_at_cycle_end: 1 });
      return null;
    },

    readWebhook(payload, headers) {
      const secret = env.RAZORPAY_WEBHOOK_SECRET?.trim();
      if (!secret || !isHmacSha256(payload, headers.get("x-razorpay-signature") ?? "", secret)) return null;
      const event = JSON.parse(payload) as { event: string; payload?: { subscription?: { entity?: Subscription } } };
      const entity = event.event.startsWith("subscription.") ? event.payload?.subscription?.entity : undefined;
      return { change: entity ? { subscriptionId: entity.id, status: statusOf(entity.status) } : null };
    },
  };
}
