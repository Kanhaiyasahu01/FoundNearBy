import Link from "next/link";
import { Container } from "@/components/layout/container";
import { PlanCard } from "@/components/marketing/plan-card";
import { PLANS } from "@/server/pricing/plans";

/**
 * The home page's pricing teaser: the four plans side by side, each linking to the full comparison.
 * Prices and labels come from the plan catalogue.
 */
export function SectionPricing() {
  return (
    <section id="pricing" className="border-b border-line bg-paper py-24 md:py-28">
      <Container>
        <p className="text-sm font-medium tracking-[0.18em] text-accent-ink uppercase">Pricing</p>
        <h2 className="mt-3 max-w-3xl font-display text-4xl leading-[1.05] font-semibold tracking-tight text-ink md:text-5xl">
          Start with a website, or let FoundNearBy grow your Google profile every week.
        </h2>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-brand-muted md:text-lg">
          Two one-time plans to get you online, and two monthly plans that keep you growing. You
          approve every change before it reaches Google.
        </p>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((plan) => (
            <PlanCard key={plan.id} plan={plan} variant="teaser" />
          ))}
        </div>

        <p className="mt-8 text-sm text-brand-muted">
          All prices are in US dollars.{" "}
          <Link href="/pricing" className="font-semibold text-ink underline underline-offset-4">
            Compare every feature
          </Link>
        </p>
      </Container>
    </section>
  );
}
