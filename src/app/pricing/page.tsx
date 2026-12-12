import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { PlanCard } from "@/components/marketing/plan-card";
import { PricingFaq } from "@/components/marketing/pricing-faq";
import { PricingTable } from "@/components/marketing/pricing-table";
import { SectionCta } from "@/components/marketing/section-cta";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { PLANS } from "@/server/pricing/plans";

export const metadata: Metadata = {
  title: "Pricing — FoundNearBy",
  description:
    "Monthly Google profile management with optional website growth. Prices in US dollars.",
};

/** Public pricing page: the plans, then the full comparison. */
export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero-sky dark bg-brand text-ink">
          <Container className="pt-28 pb-24 text-center md:pt-36 md:pb-32">
            <p className="text-sm font-semibold tracking-[0.18em] text-white/80 uppercase">Pricing</p>
            <h1 className="poster mx-auto mt-4 max-w-4xl text-6xl text-white md:text-8xl">
              Simple plans. <span className="text-gradient-on-blue">Real work done.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/85 md:text-lg">
              Keep your Google profile growing every month. You approve every change before it reaches Google. All prices are in US
              dollars.
            </p>
          </Container>
        </section>

        <section className="bg-paper">
          <Container className="pb-16 md:pb-20">
            <p className="mt-4 text-sm text-brand-muted">Pay yearly and get two months free.</p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {PLANS.map((plan) => (
                <PlanCard key={plan.id} plan={plan} />
              ))}
            </div>
          </Container>
        </section>

        <section className="bg-paper py-20 md:py-24">
          <Container>
            <h2 className="poster text-5xl text-ink md:text-6xl">
              Compare every feature
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-brand-muted md:text-base">
              A tick means it is included and working today. “Soon” means it is included in the plan
              but not built yet.
            </p>
            <div className="mt-8">
              <PricingTable />
            </div>
          </Container>
        </section>

        <PricingFaq />
        <SectionCta />
      </main>
      <SiteFooter />
    </>
  );
}
