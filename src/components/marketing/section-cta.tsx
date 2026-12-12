import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { Container } from "@/components/layout/container";

/** The closing call to action: start with the free audit, or look at the prices. */
export function SectionCta() {
  return (
    <section className="bg-paper px-3 py-10 md:px-6 md:py-16">
      <div className="reveal mx-auto max-w-6xl rounded-[2rem] bg-gradient-to-b from-[#0a2463] via-[#1d55d4] to-[#5b95f9] px-6 py-20 text-center text-white md:py-28">
        <Container>
          <h2 className="poster mx-auto max-w-3xl text-5xl md:text-8xl">
            Get found. <span className="text-gradient-on-blue">Get visited.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-white/85 md:text-lg">
            Start with a free audit. FoundNearBy does the work and you approve it.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/login" className="btn-glow ring-1 ring-white/40">
              <span className="btn-glow-icon">
                <ArrowRightIcon className="size-4" />
              </span>
              Get my free audit
            </Link>
            <Link href="/pricing" className="glass inline-flex min-h-14 items-center rounded-full px-7 text-sm font-semibold text-white hover:bg-white/20">
              See pricing
            </Link>
          </div>
        </Container>
      </div>
    </section>
  );
}
