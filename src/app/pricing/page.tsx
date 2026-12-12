import type { Metadata } from "next";
import { Container } from "@/components/layout/container";
import { PlanCard } from "@/components/marketing/plan-card";
import { PricingFaq } from "@/components/marketing/pricing-faq";
import { PricingTable } from "@/components/marketing/pricing-table";
import { SectionCta } from "@/components/marketing/section-cta";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { plansByBilling } from "@/server/pricing/plans";

export const metadata: Metadata = {
  title: "Pricing — FoundNearBy",
  description:
    "Plans for a website, a Google profile set up once, or monthly Google profile management with optional website growth. Prices in US dollars.",
};

/** Public pricing page: monthly plans first, then one-time plans, then the full comparison. */
export default function PricingPage() {
  const { monthly, oneTime } = plansByBilling();

  return (
    <>
      <SiteHeader />
      <main>
        <section className="relative overflow-hidden border-b border-line bg-paper">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(61,123,255,0.35),transparent_50%)]" />
          <Container className="relative pt-28 pb-16 md:pt-36 md:pb-20">
            <p className="text-sm font-medium tracking-[0.18em] text-accent-ink uppercase">
              Pricing
            </p>
            <h1 className="mt-3 max-w-3xl font-display text-4xl leading-[1.05] font-semibold tracking-tight text-ink sm:text-5xl md:text-6xl">
              Simple plans for getting found and staying trusted.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-brand-muted md:text-lg">
              Keep your Google profile growing every month, or get a website and a profile set up
              once. You approve every change before it reaches Google. All prices are in US
              dollars.
            </p>

            <h2 className="mt-14 font-display text-2xl font-semibold tracking-tight text-ink">
              Monthly: keep growing
            </h2>
            <p className="mt-1 text-sm text-brand-muted">
              Pay yearly and get two months free.
            </p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {monthly.map((plan) => (
                <PlanCard key={plan.id} plan={plan} />
              ))}
            </div>

            <h2 className="mt-14 font-display text-2xl font-semibold tracking-tight text-ink">
              One time: get set up
            </h2>
            <p className="mt-1 text-sm text-brand-muted">
              Pay once. Add a monthly plan whenever you want it kept growing.
            </p>
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {oneTime.map((plan) => (
                <PlanCard key={plan.id} plan={plan} />
              ))}
            </div>
          </Container>
        </section>

        <section className="border-b border-line bg-paper py-20 md:py-24">
          <Container>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">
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
