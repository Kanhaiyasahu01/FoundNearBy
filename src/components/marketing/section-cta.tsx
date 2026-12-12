import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/layout/container";
import { cn } from "@/lib/utils";

/** The closing call to action: start with the free audit, or look at the prices. */
export function SectionCta() {
  return (
    <section className="relative overflow-hidden bg-brand py-24 text-white md:py-28">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(214,242,106,0.22),transparent_55%)]" />
      <Container className="relative flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <h2 className="font-display text-4xl leading-[1.05] font-semibold tracking-tight md:text-5xl">
            Give your Google profile the weekly care it needs.
          </h2>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-white/70 md:text-lg">
            Start with a free audit. FoundNearBy does the work and you approve it.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/login"
            className={cn(
              buttonVariants({ size: "lg" }),
              "h-12 rounded-full px-6 text-sm font-semibold"
            )}
          >
            Get my free audit
            <ArrowRightIcon data-icon="inline-end" />
          </Link>
          <Link
            href="/pricing"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "h-12 rounded-full border-white/20 bg-transparent px-6 text-sm font-semibold text-white hover:bg-white/10 hover:text-lime"
            )}
          >
            See pricing
          </Link>
        </div>
      </Container>
    </section>
  );
}
