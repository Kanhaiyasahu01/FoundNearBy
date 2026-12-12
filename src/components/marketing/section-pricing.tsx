import Link from "next/link";
import { Container } from "@/components/layout/container";
import { PlanCard } from "@/components/marketing/plan-card";
import { PLANS } from "@/server/pricing/plans";

/**
 * The home page's pricing teaser: the plans side by side, each linking to the full comparison.
 * Prices and labels come from the plan catalogue.
 */
export function SectionPricing() {
  return (
    <section id="pricing" className="bg-paper-deep py-20 md:py-28">
      <Container>
        <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">Pricing</p>
        <h2 className="poster mt-3 max-w-4xl text-5xl text-ink md:text-7xl">
          Pick your plan. <span className="text-gradient">Keep growing.</span>
        </h2>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-brand-muted md:text-lg">
          Two monthly plans that keep you growing. You approve every change before it reaches Google.
        </p>

        <div className="mt-12 grid gap-5 md:grid-cols-2">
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
