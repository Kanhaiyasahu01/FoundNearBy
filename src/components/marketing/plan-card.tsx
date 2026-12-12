import { ArrowRightIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatUsd, yearlySavingUsd, type Plan } from "@/server/pricing/plans";

type PlanCardProps = {
  plan: Plan;
  /** "teaser" is the short card on the home page; "full" is the pricing page card. */
  variant?: "full" | "teaser";
};

/** The badge that says whether a plan can be started today. */
function StatusBadge({ plan, onDark }: { plan: Plan; onDark: boolean }) {
  const open = plan.status === "early_access";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold",
        open
          ? "bg-lime text-accent-ink"
          : onDark
            ? "bg-white/10 text-white/80"
            : "bg-paper-deep text-brand-muted"
      )}
    >
      {open ? "Early access" : "Coming soon"}
    </span>
  );
}

/**
 * One plan: name, price in US dollars, what it is for, and what it includes. Prices come from the plan
 * catalogue, never typed here. Every plan's button goes to the free audit, which is the one step that
 * works for a visitor today; a plan that is not open yet says so instead of offering a checkout.
 */
export function PlanCard({ plan, variant = "full" }: PlanCardProps) {
  const dark = plan.popular;
  const monthly = plan.billing === "monthly";
  const saving = yearlySavingUsd(plan);
  const highlights = variant === "teaser" ? plan.highlights.slice(0, 3) : plan.highlights;

  return (
    <article
      className={cn(
        "relative flex h-full flex-col rounded-3xl border p-6 md:p-7",
        dark
          ? "border-brand bg-brand text-white shadow-[0_24px_60px_-28px_rgba(11,31,23,0.7)]"
          : "border-line bg-card text-ink"
      )}
      aria-labelledby={`plan-${plan.id}`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 id={`plan-${plan.id}`} className="font-display text-2xl font-semibold tracking-tight">
          {plan.name}
        </h3>
        <StatusBadge plan={plan} onDark={dark} />
      </div>

      {plan.popular ? (
        <p className="mt-2 text-xs font-semibold tracking-[0.14em] text-lime uppercase">
          Most popular
        </p>
      ) : null}

      <p className={cn("mt-3 text-sm leading-relaxed", dark ? "text-white/75" : "text-brand-muted")}>
        {plan.tagline}
      </p>

      <div className="mt-6">
        <p className="flex items-baseline gap-1.5">
          <span className="font-display text-4xl font-semibold tracking-tight">
            {formatUsd(plan.priceUsd)}
          </span>
          <span className={cn("text-sm", dark ? "text-white/70" : "text-brand-muted")}>
            {monthly ? "/ month" : "one time"}
          </span>
        </p>
        <p className={cn("mt-1 text-xs", dark ? "text-white/60" : "text-brand-muted")}>
          USD
          {plan.yearlyUsd !== null
            ? ` · or ${formatUsd(plan.yearlyUsd)} a year, save ${formatUsd(saving)}`
            : ""}
        </p>
      </div>

      <p className={cn("mt-5 text-sm font-medium", dark ? "text-white/90" : "text-ink")}>
        {plan.audience}
      </p>

      <ul className="mt-4 flex flex-1 flex-col gap-2.5">
        {highlights.map((item) => (
          <li key={item} className="flex gap-2.5 text-sm leading-snug">
            <CheckIcon
              className={cn("mt-0.5 size-4 shrink-0", dark ? "text-lime" : "text-accent-ink")}
              aria-hidden="true"
            />
            <span className={dark ? "text-white/90" : "text-ink"}>{item}</span>
          </li>
        ))}
      </ul>

      {variant === "full" && plan.note ? (
        <p className={cn("mt-4 text-xs leading-relaxed", dark ? "text-white/60" : "text-brand-muted")}>
          {plan.note}
        </p>
      ) : null}

      <div className="mt-6">
        <Link
          href={variant === "teaser" ? "/pricing" : "/login"}
          className={cn(
            buttonVariants({ size: "lg", variant: dark ? "default" : "outline" }),
            "h-12 w-full rounded-full text-sm font-semibold"
          )}
        >
          {variant === "teaser"
            ? "See what is included"
            : plan.status === "early_access"
              ? "Get a free audit"
              : "Start with a free audit"}
          <ArrowRightIcon data-icon="inline-end" />
        </Link>
        {variant === "full" && plan.status === "coming_soon" ? (
          <p className={cn("mt-2 text-center text-xs", dark ? "text-white/60" : "text-brand-muted")}>
            Opens soon. The audit is free today.
          </p>
        ) : null}
      </div>
    </article>
  );
}
