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
  description: "Plans that keep your Google profile accurate, active and trusted, so local customers find and choose you. Prices in rupees.",
};

/** Public pricing page: the plans, then the full comparison. */
export default function PricingPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="bg-brand text-white">
          <Container className="pt-32 pb-28 text-center md:pt-44 md:pb-36">
            <h1 className="poster mx-auto max-w-5xl text-[clamp(3.5rem,11vw,8rem)]">
              <span className="block">Simple plans.</span> <span className="block text-lime">Real work done.</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-white/80 md:text-lg">
              Stay accurate, active and trusted on Google every month. You approve every change before it reaches Google. All prices are in Indian
              rupees, plus GST.
            </p>
            <p className="mx-auto mt-6 w-fit rounded-full border border-white/15 px-4 py-1.5 text-xs font-semibold text-lime">
              Pay yearly and get two months free
            </p>
          </Container>
        </section>

        {/* The plan cards overlap the dark header, so the price is the first thing under the promise. */}
        <section className="bg-paper pb-10">
          <Container>
            <div className="relative -mt-16 grid gap-5 md:grid-cols-2">
              {PLANS.map((plan) => (
                <PlanCard key={plan.id} plan={plan} />
              ))}
            </div>
          </Container>
        </section>

        <section className="border-b border-line bg-paper py-20 md:py-24">
          <Container>
            <h2 className="poster text-5xl text-ink md:text-7xl">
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
