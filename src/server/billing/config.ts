/** Billing settings and rules. Pure: no I/O. */

/** Changes a workspace may approve before a plan is needed. */
export const FREE_APPROVALS = 3;

/** Stripe subscription states that keep the plan open. `past_due` stays open while Stripe retries the card. */
const PAID_STATUSES = new Set(["active", "trialing", "past_due"]);

/**
 * The Stripe secret key, or null when billing is off. Only test-mode keys are accepted: this build must
 * never be able to charge a real card, so a live key turns billing off.
 */
export function stripeKey(env: Readonly<Record<string, string | undefined>> = process.env): string | null {
  const key = env.STRIPE_SECRET_KEY?.trim() ?? "";
  return /^(sk|rk)_test_\w+$/.test(key) ? key : null;
}

/** Whether a stored subscription status counts as paid. */
export function isPaidStatus(status: string | null | undefined): boolean {
  return status != null && PAID_STATUSES.has(status);
}
