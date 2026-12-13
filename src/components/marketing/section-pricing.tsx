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
    <section id="pricing" className="border-b border-line bg-paper py-24 md:py-28">
      <Container>
        <p className="text-sm font-semibold text-accent-ink dark:text-lime">Pricing</p>
        <h2 className="poster mt-3 text-6xl text-ink md:text-8xl">Pick your plan. Keep growing.</h2>
        <p className="mt-6 max-w-2xl text-base leading-relaxed text-brand-muted md:text-lg">
          Two monthly plans that keep your business easy to find and trust. You approve every change before it reaches Google.
        </p>

        <div className="mt-12 grid gap-5 md:grid-cols-2">
          {PLANS.map((plan) => (
            <PlanCard key={plan.id} plan={plan} variant="teaser" />
          ))}
        </div>

        <p className="mt-8 text-sm text-brand-muted">
          All prices are in Indian rupees, plus GST.{" "}
          <Link href="/pricing" className="font-semibold text-ink underline underline-offset-4">
            Compare every feature
          </Link>
        </p>
      </Container>
    </section>
  );
}
