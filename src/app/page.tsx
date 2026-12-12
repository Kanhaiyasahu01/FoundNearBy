import { Hero } from "@/components/marketing/hero";
import { SectionAudience } from "@/components/marketing/section-audience";
import { SectionAudit } from "@/components/marketing/section-audit";
import { SectionCta } from "@/components/marketing/section-cta";
import { SectionFaq } from "@/components/marketing/section-faq";
import { SectionFeatures } from "@/components/marketing/section-features";
import { SectionHow } from "@/components/marketing/section-how";
import { SectionPricing } from "@/components/marketing/section-pricing";
import { SectionShowcase } from "@/components/marketing/section-showcase";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <SectionShowcase />
        <SectionFeatures />
        <SectionHow />
        <SectionAudience />
        <SectionPricing />
        <SectionAudit />
        <SectionFaq />
        <SectionCta />
      </main>
      <SiteFooter />
    </>
  );
}
