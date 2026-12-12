# 0048: One payment port, Razorpay by default

**Status:** accepted, 2026-12-12. Extends 0047.

## Context

New Indian Stripe accounts are invite-only, and the owner wants to move between Razorpay and Stripe.

## Decision

Product code uses a `PaymentProvider` port. `PAYMENT_PROVIDER` picks the adapter, Razorpay by default. Razorpay bills
in rupees (dollar charges need international payments enabled); Stripe in dollars. Only test keys are accepted.

## Consequences

Public pricing still shows dollars while Razorpay checkout charges rupees; decide one currency before real money.
Existing subscriptions stay with the gateway that sold them.
