import "server-only";

import { razorpayProvider } from "@/server/billing/providers/razorpay";
import { stripeProvider } from "@/server/billing/providers/stripe";
import type { PaymentProvider, PaymentProviderId } from "@/server/billing/providers/types";

type Env = Readonly<Record<string, string | undefined>>;

const PROVIDERS: Record<PaymentProviderId, (env: Env) => PaymentProvider | null> = {
  razorpay: razorpayProvider,
  stripe: stripeProvider,
};

/** The named gateway if its test keys are set, else null. */
export function paymentProviderById(id: string, env: Env = process.env): PaymentProvider | null {
  return Object.hasOwn(PROVIDERS, id) ? PROVIDERS[id as PaymentProviderId](env) : null;
}

/** The gateway new checkouts use (`PAYMENT_PROVIDER`, Razorpay by default). Null means billing is off. */
export function getPaymentProvider(env: Env = process.env): PaymentProvider | null {
  return paymentProviderById(env.PAYMENT_PROVIDER?.trim() || "razorpay", env);
}
