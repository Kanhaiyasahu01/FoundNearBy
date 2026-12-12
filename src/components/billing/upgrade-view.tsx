import { CheckIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { openBillingPortalAction, startCheckoutAction } from "@/server/billing/actions";
import { FREE_APPROVALS } from "@/server/billing/config";
import { loadBillingState } from "@/server/billing/entitlement";
import { getWorkspace } from "@/server/business/access";
import { formatUsd, planById, yearlyPriceUsd } from "@/server/pricing/plans";

type UpgradeViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const ERRORS: Record<string, string> = {
  checkout: "Checkout did not finish, so nothing was charged. Please try again.",
  portal: "The billing page could not be opened. Please try again later.",
};

/** The paywall and the plan page in one: what was used, what Essentials adds, and the Stripe checkout. */
export async function UpgradeView({ searchParams }: UpgradeViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (!workspace) redirect("/onboarding");
  const [state, params] = await Promise.all([loadBillingState(workspace.organizationId), searchParams]);
  const plan = planById("essentials");
  const error = ERRORS[String(params.error)];

  return (
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="font-display text-3xl text-ink">
        {state.subscribed ? "You are on Essentials" : state.left === 0 ? "Keep your profile growing" : "Your plan"}
      </h1>
      <p className="mt-2 text-sm text-brand-muted">
        {!state.enabled
          ? "Billing is not set up on this server, so nothing is limited."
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

      {state.enabled ? (
        <section className="mt-6 rounded-3xl border border-line bg-card p-6">
          <h2 className="font-display text-xl text-ink">{plan.name}</h2>
          <p className="mt-1 text-sm text-brand-muted">{plan.tagline}</p>
          <p className="mt-4 text-3xl font-semibold text-ink">
            {formatUsd(plan.priceUsd)} <span className="text-sm font-normal text-brand-muted">/ month</span>
          </p>
          <ul className="mt-4 flex flex-col gap-2">
            {plan.highlights.map((item) => (
              <li key={item} className="flex gap-2 text-sm text-ink">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
          {state.subscribed ? (
            <form action={openBillingPortalAction} className="mt-6">
              <Button type="submit" variant="outline" size="lg" className="h-12 w-full">
                Manage or cancel
              </Button>
            </form>
          ) : (
            <form action={startCheckoutAction} className="mt-6 flex flex-col gap-2">
              <Button type="submit" name="interval" value="month" size="lg" className="h-12 w-full">
                Subscribe monthly
              </Button>
              <Button type="submit" name="interval" value="year" variant="outline" size="lg" className="h-12 w-full">
                Pay {formatUsd(yearlyPriceUsd(plan.priceUsd))} a year, two months free
              </Button>
              <p className="mt-1 text-center text-xs text-brand-muted">
                Test mode: use card 4242 4242 4242 4242, any future date and any CVC. No money moves.
              </p>
            </form>
          )}
        </section>
      ) : null}
    </div>
  );
}
