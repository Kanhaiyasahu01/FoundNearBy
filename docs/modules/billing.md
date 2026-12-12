# Billing

**Purpose:** the paywall. A workspace may approve 3 changes free; sending more to Google needs Essentials.

**Code:** `src/server/billing/`, `src/app/api/billing/`, pages `/upgrade` and `/upgrade/pay`. Decisions:
[ADR 0047](../decisions/0047-stripe-test-mode-billing.md), [ADR 0048](../decisions/0048-payment-provider-port.md).

## Switching gateway

`PAYMENT_PROVIDER=razorpay` (default) or `stripe`, with that gateway's **test** keys. A live or missing key turns
billing off and nothing is limited. A subscription remembers its gateway, so it can still be cancelled after a switch.

| | Razorpay | Stripe |
|---|---|---|
| Keys | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | `STRIPE_SECRET_KEY` |
| Price | ₹5,999 a month | $69 a month |
| Checkout | Popup on `/upgrade/pay` | Stripe's hosted page |
| Cancel | Button here, ends with the period | Stripe's billing portal (save its settings once) |
| Webhook (optional) | `/api/billing/webhook/razorpay`, `subscription.*` events | `/api/billing/webhook/stripe`, `customer.subscription.*` |

Yearly is ten months' price. Without a webhook, a failed renewal or cancellation is not noticed.

## Adding a gateway

Implement `PaymentProvider` (`providers/types.ts`) and register it in `providers/index.ts`.

## Limits

The free limit covers owner approvals and automatic review replies, not website builds. Two approvals at the same
instant can pass it by one.
