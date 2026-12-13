import { PillLink } from "@/components/marketing/pill-link";
import { Container } from "@/components/layout/container";

/** The closing call to action: start with the free audit, or look at the prices. */
export function SectionCta() {
  return (
    <section className="bg-brand pt-24 pb-16 text-center text-white md:pt-36">
      <Container>
        <h2 className="poster text-[clamp(4rem,15vw,11rem)]">
          <span className="block">Get found.</span> <span className="block text-lime">Get chosen.</span>
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-white/80 md:text-lg">
          Start with a free audit and see what stops nearby customers from finding you.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <PillLink href="/login">Get my free audit</PillLink>
          <PillLink href="/pricing" tone="outline">
            See pricing
          </PillLink>
        </div>
      </Container>
    </section>
  );
}
