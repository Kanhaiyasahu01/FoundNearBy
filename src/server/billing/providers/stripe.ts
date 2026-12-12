import "server-only";

import type { PaymentProvider, SubscriptionStatus } from "@/server/billing/providers/types";
import { isHmacSha256 } from "@/server/billing/providers/signature";
import { planById, yearlyPriceUsd } from "@/server/pricing/plans";

/** How old a webhook may be before it is refused, so a captured one cannot be replayed later. */
const WEBHOOK_TOLERANCE_S = 300;

type Session = {
  status: string | null;
  client_reference_id: string | null;
  customer: string | null;
  subscription: { id: string; status: string } | string | null;
  url: string | null;
};

function statusOf(status: string): SubscriptionStatus {
  if (status === "active" || status === "trialing") return "active";
  if (status === "past_due") return "past_due";
  return status === "canceled" ? "canceled" : "inactive";
}

/** Whether `header` (Stripe-Signature) really signs `payload` with the endpoint secret. */
export function isValidStripeSignature(payload: string, header: string, secret: string, nowMs = Date.now()): boolean {
  const parts = header.split(",").map((part) => part.split("=", 2));
  const timestamp = parts.find(([name]) => name === "t")?.[1] ?? "";
  if (!timestamp || Math.abs(nowMs / 1000 - Number(timestamp)) > WEBHOOK_TOLERANCE_S) return false;
  return parts.some(([name, value]) => name === "v1" && isHmacSha256(`${timestamp}.${payload}`, value ?? "", secret));
}

/** Stripe hosted Checkout and billing portal. Test keys only, so this build can never charge a real card. */
export function stripeProvider(env: Readonly<Record<string, string | undefined>>): PaymentProvider | null {
  const key = env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (!/^(sk|rk)_test_\w+$/.test(key)) return null;

  async function request<T>(method: "GET" | "POST", path: string, params: Record<string, string> = {}): Promise<T> {
    const query = new URLSearchParams(params).toString();
    const response = await fetch(`https://api.stripe.com/v1/${path}${method === "GET" && query ? `?${query}` : ""}`, {
      method,
      headers: {
        authorization: `Bearer ${key}`,
        ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      },
      body: method === "POST" ? query : undefined,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const body = (await response.json()) as T & { error?: { message?: string } };
    if (!response.ok) throw new Error(body.error?.message ?? `Stripe answered ${response.status}`);
    return body;
  }

  const price = (interval: "month" | "year") => {
    const monthly = planById("essentials").priceUsd;
    return { amount: interval === "year" ? yearlyPriceUsd(monthly) : monthly, currency: "USD" as const };
  };

  return {
    id: "stripe",
    price,
    testHint: "Test mode: card 4242 4242 4242 4242, any future date and any CVC. No money moves.",
    manageLabel: "Manage or cancel",

    async startCheckout({ organizationId, interval, appUrl }) {
      const session = await request<Session>("POST", "checkout/sessions", {
        mode: "subscription",
        client_reference_id: organizationId,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(price(interval).amount * 100),
        "line_items[0][price_data][recurring][interval]": interval,
        "line_items[0][price_data][product_data][name]": `FoundNearBy ${planById("essentials").name}`,
        success_url: `${appUrl}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appUrl}/upgrade`,
      });
      if (!session.url) throw new Error("Stripe returned no checkout page.");
      return session.url;
    },

    async confirmReturn(params, organizationId) {
      const sessionId = params.get("session_id") ?? "";
      if (!/^cs_test_\w+$/.test(sessionId)) return null;
      const session = await request<Session>("GET", `checkout/sessions/${sessionId}`, { "expand[]": "subscription" });
      const subscription = typeof session.subscription === "object" ? session.subscription : null;
      if (session.status !== "complete" || session.client_reference_id !== organizationId || !subscription) return null;
      return { subscriptionId: subscription.id, customerId: session.customer, status: statusOf(subscription.status) };
    },

    async manage({ customerId }, returnUrl) {
      if (!customerId) throw new Error("No Stripe customer is saved.");
      const session = await request<{ url: string }>("POST", "billing_portal/sessions", { customer: customerId, return_url: returnUrl });
      return session.url;
    },

    readWebhook(payload, headers) {
      const secret = env.STRIPE_WEBHOOK_SECRET?.trim();
      if (!secret || !isValidStripeSignature(payload, headers.get("stripe-signature") ?? "", secret)) return null;
      const event = JSON.parse(payload) as { type: string; data: { object: { id: string; status: string } } };
      if (event.type !== "customer.subscription.updated" && event.type !== "customer.subscription.deleted") return { change: null };
      return { change: { subscriptionId: event.data.object.id, status: statusOf(event.data.object.status) } };
    },
  };
}
