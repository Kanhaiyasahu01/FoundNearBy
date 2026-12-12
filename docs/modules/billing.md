# Billing (Stripe, test mode)

**Purpose:** the paywall. A workspace may approve 3 changes free; sending more to Google needs Essentials.

**Code:** `src/server/billing/`, `src/app/api/stripe/`, page `/upgrade`. Decision: [ADR 0047](../decisions/0047-stripe-test-mode-billing.md).

- `STRIPE_SECRET_KEY` must be a test key (`sk_test_` or `rk_test_`). Empty or live: billing is off and nothing is limited.
- Checkout is Stripe's hosted page. Prices come from `src/server/pricing/plans.ts`; nothing needs creating in Stripe.
- The return route reads the session back from Stripe before marking the organization paid.
- `STRIPE_WEBHOOK_SECRET` (optional) keeps the status current after a failed renewal or a cancellation. Endpoint:
  `/api/stripe/webhook`, events `customer.subscription.updated` and `customer.subscription.deleted`.
- "Manage or cancel" opens Stripe's billing portal, which must be saved once in the Stripe dashboard.
- The limit covers owner approvals (single, post series, photo batch) and automatic review replies. Website builds
  are not limited. Two approvals at the same instant can pass the limit by one.

Test card: `4242 4242 4242 4242`, any future date, any CVC.
