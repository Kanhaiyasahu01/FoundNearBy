import { CheckIcon } from "lucide-react";
import {
  FEATURE_GROUPS,
  PLANS,
  includes,
  type PlanFeature,
  type PlanId,
} from "@/server/pricing/plans";
import { cn } from "@/lib/utils";

/** One table cell: a tick when the plan includes a ready feature, "Soon" when it will, a dash when it does not. */
function Cell({ feature, planId }: { feature: PlanFeature; planId: PlanId }) {
  if (!includes(feature, planId)) {
    return (
      <>
        <span aria-hidden="true" className="text-brand-muted/60">
          –
        </span>
        <span className="sr-only">Not included</span>
      </>
    );
  }
  if (feature.status === "coming_soon") {
    return (
      <>
        <span
          aria-hidden="true"
          className="rounded-full bg-paper-deep px-2 py-0.5 text-[11px] font-semibold text-brand-muted"
        >
          Soon
        </span>
        <span className="sr-only">Included, coming soon</span>
      </>
    );
  }
  return (
    <>
      <CheckIcon className="mx-auto size-4 text-accent-ink" aria-hidden="true" />
      <span className="sr-only">Included</span>
    </>
  );
}

/** The wide comparison table: every feature against the four plans. Shown from tablet width up. */
function WideTable() {
  return (
    <div className="relative hidden overflow-x-auto rounded-3xl border border-line bg-card md:block">
      <table className="w-full min-w-[760px] border-collapse text-left text-sm">
        <caption className="sr-only">
          What each FoundNearBy plan includes. Soon means the feature is included but not built yet.
        </caption>
        <thead>
          <tr className="border-b border-line">
            <th
              scope="col"
              className="sticky left-0 z-10 w-[34%] bg-card px-4 py-4 text-xs font-semibold tracking-[0.12em] text-brand-muted uppercase"
            >
              Feature
            </th>
            {PLANS.map((plan) => (
              <th
                key={plan.id}
                scope="col"
                className="px-3 py-4 text-center font-display text-base font-semibold text-ink"
              >
                {plan.name}
              </th>
            ))}
          </tr>
        </thead>
        {FEATURE_GROUPS.map((group) => (
          <tbody key={group.title}>
            <tr>
              <th
                scope="colgroup"
                colSpan={PLANS.length + 1}
                className="sticky left-0 bg-paper-deep px-4 py-2.5 text-xs font-semibold tracking-[0.12em] text-ink uppercase"
              >
                {group.title}
              </th>
            </tr>
            {group.features.map((feature) => (
              <tr key={feature.label} className="border-b border-line last:border-b-0">
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-card px-4 py-3 text-left align-top text-sm font-medium text-ink"
                >
                  {feature.label}
                  {feature.hint ? (
                    <span className="mt-0.5 block text-xs font-normal text-brand-muted">
                      {feature.hint}
                    </span>
                  ) : null}
                </th>
                {PLANS.map((plan) => (
                  <td key={plan.id} className="px-3 py-3 text-center align-middle">
                    <Cell feature={feature} planId={plan.id} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/**
 * The phone version: no sideways scrolling. Each feature is a short entry with the plans that include
 * it as chips; a plan that will include it but does not have it built yet says "Soon". A plan not
 * listed does not include the feature.
 */
function StackedList() {
  return (
    <div className="flex flex-col gap-4 md:hidden">
      {FEATURE_GROUPS.map((group) => (
        <section
          key={group.title}
          aria-label={group.title}
          className="overflow-hidden rounded-3xl border border-line bg-card"
        >
          <h3 className="bg-paper-deep px-4 py-2.5 text-xs font-semibold tracking-[0.12em] text-ink uppercase">
            {group.title}
          </h3>
          <ul>
            {group.features.map((feature) => (
              <li key={feature.label} className="border-t border-line px-4 py-3.5 first:border-t-0">
                <p className="text-sm font-medium text-ink">{feature.label}</p>
                {feature.hint ? (
                  <p className="mt-0.5 text-xs leading-snug text-brand-muted">{feature.hint}</p>
                ) : null}
                <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Included in">
                  {PLANS.filter((plan) => includes(feature, plan.id)).map((plan) => (
                    <li
                      key={plan.id}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                        feature.status === "ready"
                          ? "bg-lime/70 text-accent-ink"
                          : "bg-paper-deep text-brand-muted"
                      )}
                    >
                      {feature.status === "ready" ? (
                        <CheckIcon className="size-3" aria-hidden="true" />
                      ) : null}
                      {plan.name}
                      {feature.status === "coming_soon" ? (
                        <span className="font-normal"> · soon</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * The full comparison: every feature against the four plans. A table from tablet width up; on a phone
 * a stacked list, so the page never needs sideways scrolling and every plan is visible at once.
 */
export function PricingTable() {
  return (
    <>
      <WideTable />
      <StackedList />
    </>
  );
}
