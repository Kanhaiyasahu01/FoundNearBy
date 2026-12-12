/** Billing rules shared by every payment provider. Pure: no I/O. */

/** Changes a workspace may approve before a plan is needed. */
export const FREE_APPROVALS = 3;

/** Subscription states that keep the plan open. `past_due` stays open while the provider retries the payment. */
const PAID_STATUSES = new Set(["active", "trialing", "past_due"]);

/** Whether a stored subscription status counts as paid. */
export function isPaidStatus(status: string | null | undefined): boolean {
  return status != null && PAID_STATUSES.has(status);
}
