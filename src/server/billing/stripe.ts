import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { stripeKey } from "@/server/billing/config";

/** How old a webhook may be before it is refused, so a captured one cannot be replayed later. */
const WEBHOOK_TOLERANCE_S = 300;

/** The parts of Stripe's objects this app reads. */
export type CheckoutSession = {
  id: string;
  status: string | null;
  client_reference_id: string | null;
  customer: string | null;
  subscription: { id: string; status: string } | string | null;
  url: string | null;
};

/** One call to Stripe's REST API, form-encoded as Stripe expects. Throws with Stripe's message. */
export async function stripeRequest<T>(method: "GET" | "POST", path: string, params: Record<string, string> = {}): Promise<T> {
  const key = stripeKey();
  if (!key) throw new Error("Stripe is not set up.");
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

/** Whether `header` (Stripe-Signature) really signs `payload` with the endpoint secret. */
export function isValidSignature(payload: string, header: string, secret: string, nowMs = Date.now()): boolean {
  const parts = header.split(",").map((part) => part.split("=", 2));
  const timestamp = parts.find(([name]) => name === "t")?.[1] ?? "";
  if (!timestamp || Math.abs(nowMs / 1000 - Number(timestamp)) > WEBHOOK_TOLERANCE_S) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex"));
  return parts.some(([name, value]) => {
    const given = Buffer.from(value ?? "");
    return name === "v1" && given.length === expected.length && timingSafeEqual(given, expected);
  });
}
