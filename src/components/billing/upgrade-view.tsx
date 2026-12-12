import { CheckIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { manageSubscriptionAction, startCheckoutAction } from "@/server/billing/actions";
import { FREE_APPROVALS } from "@/server/billing/config";
import { loadBillingState } from "@/server/billing/entitlement";
import { getPaymentProvider } from "@/server/billing/providers";
import { getWorkspace } from "@/server/business/access";
import { planById } from "@/server/pricing/plans";

type UpgradeViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const ERRORS: Record<string, string> = {
  checkout: "Checkout did not finish, so nothing was charged. Please try again.",
  manage: "The subscription could not be changed. Please try again later.",
};

/** The paywall and the plan page in one: what was used, what Essentials adds, and the Stripe checkout. */
export async function UpgradeView({ searchParams }: UpgradeViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace) redirect("/onboarding");
  const [state, params] = await Promise.all([loadBillingState(workspace.organizationId), searchParams]);
  const plan = planById("essentials");
  const error = ERRORS[String(params.error)];
  const provider = getPaymentProvider();
  const money = (interval: "month" | "year") => {
    // Without a gateway the plan is still shown, at its list price.
    const { amount, currency } = provider?.price(interval) ?? { amount: interval === "month" ? plan.priceUsd : plan.yearlyUsd, currency: "USD" };
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  };

  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="font-display text-3xl text-ink">
        {state.subscribed ? "You are on Essentials" : state.left === 0 ? "Keep your profile growing" : "Your plan"}
      </h1>
      <p className="mt-2 text-sm text-brand-muted">
        {!state.enabled
          ? "You are on the free plan."
          : state.subscribed
            ? "Approve as many changes as you like."
            : `Free plan: ${Math.min(state.used, FREE_APPROVALS)} of ${FREE_APPROVALS} free changes used.`}
      </p>

      {params.paid && state.subscribed ? (
        <p role="status" className="mt-4 rounded-2xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          Payment received. Thank you.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 rounded-2xl border border-line px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}

      {params.cancelled ? (
        <p role="status" className="mt-4 rounded-2xl bg-lime/40 px-4 py-3 text-sm font-medium text-ink">
          Cancelled. Your plan stays open until the end of the period you paid for.
        </p>
      ) : null}

      <section className="mt-6 rounded-3xl border border-line bg-card p-6">
          <h2 className="font-display text-xl text-ink">{plan.name}</h2>
          <p className="mt-1 text-sm text-brand-muted">{plan.tagline}</p>
          <p className="mt-4 text-3xl font-semibold text-ink">
            {money("month")} <span className="text-sm font-normal text-brand-muted">/ month</span>
          </p>
          <ul className="mt-4 flex flex-col gap-2">
            {plan.highlights.map((item) => (
              <li key={item} className="flex gap-2 text-sm text-ink">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
          {!provider ? (
            <p className="mt-6 rounded-2xl bg-paper-deep px-4 py-3 text-center text-sm text-brand-muted">
              Checkout is switched off on this copy of the app. Add Stripe or Razorpay test keys to turn it on.
            </p>
          ) : state.subscribed ? (
            <form action={manageSubscriptionAction} className="mt-6">
              <Button type="submit" variant="outline" size="lg" className="h-12 w-full">
                {provider.manageLabel}
              </Button>
            </form>
          ) : (
            <form action={startCheckoutAction} className="mt-6 flex flex-col gap-2">
              <Button type="submit" name="interval" value="month" size="lg" className="h-12 w-full">
                Subscribe monthly
              </Button>
              <Button type="submit" name="interval" value="year" variant="outline" size="lg" className="h-12 w-full">
                Pay {money("year")} a year, two months free
              </Button>
              <p className="mt-1 text-center text-xs text-brand-muted">
                {provider.testHint}
              </p>
            </form>
          )}
      </section>
    </div>
  );
}
