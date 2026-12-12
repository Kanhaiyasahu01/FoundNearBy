/**
 * The payment port. Product code talks only to this, so a gateway is chosen by settings alone and adding
 * another one means one new file here. Statuses are normalised to `active`, `past_due`, `canceled` or
 * `inactive`, whatever the gateway calls them.
 */

export type PaymentProviderId = "razorpay" | "stripe";
export type BillingInterval = "month" | "year";
export type SubscriptionStatus = "active" | "past_due" | "canceled" | "inactive";

export type ProviderSubscription = {
  subscriptionId: string;
  /** The gateway's customer, when it has one. */
  customerId: string | null;
  status: SubscriptionStatus;
};

/** What a webhook says changed. */
export type SubscriptionChange = { subscriptionId: string; status: SubscriptionStatus };

export type PaymentProvider = {
  readonly id: PaymentProviderId;
  /** Price of Essentials in this gateway's currency, in whole units. */
  price(interval: BillingInterval): { amount: number; currency: "INR" | "USD" };
  /** Shown under the pay buttons so a tester knows what to type. */
  readonly testHint: string;
  readonly manageLabel: string;
  /** Start a subscription and return where to send the owner. */
  startCheckout(input: { organizationId: string; interval: BillingInterval; appUrl: string }): Promise<string>;
  /** Check what came back from checkout with the gateway. Null unless it is paid and belongs to this organization. */
  confirmReturn(params: URLSearchParams, organizationId: string): Promise<ProviderSubscription | null>;
  /** Manage or cancel. A URL to open, or null when the change was made here. */
  manage(subscription: { subscriptionId: string; customerId: string | null }, returnUrl: string): Promise<string | null>;
  /** Null when the signature is wrong; `change` is null for events that change nothing. */
  readWebhook(payload: string, headers: Headers): { change: SubscriptionChange | null } | null;
  /** Only for gateways whose checkout opens inside our page: what that widget needs. */
  widget?(subscriptionId: string, organizationId: string): Promise<{ keyId: string; subscriptionId: string } | null>;
};
