import { ArrowRightIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/layout/container";
import { cn } from "@/lib/utils";

const checks = [
  "How complete your business profile is",
  "Whether your website loads and works on a phone",
  "Whether customers can reach you: phone, WhatsApp, email",
  "Whether your Google profile is linked to FoundNearBy",
  "A short list of what to fix first, and why",
] as const;

/** The free audit: what it checks today, and what connecting Google adds. */
export function SectionAudit() {
  return (
    <section id="audit" className="bg-paper py-20 md:py-28">
      <Container className="grid gap-12 md:grid-cols-[1.05fr_0.95fr] md:items-center md:gap-16">
        <div className="reveal">
          <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">
            Free, and takes a few minutes
          </p>
          <h2 className="poster mt-3 text-5xl text-ink md:text-7xl">
            See how you <span className="text-gradient">look today.</span>
          </h2>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-brand-muted md:text-lg">
            Start with a free audit of your business. When you connect your Google profile,
            FoundNearBy goes further: a Local Visibility Score from your live Google profile and a weekly
            plan of what to fix.
          </p>

          <Link
            href="/login"
            className={cn(
              buttonVariants({ size: "lg" }),
              "mt-8 inline-flex h-12 rounded-xl px-6 text-sm font-semibold"
            )}
          >
            Get my free audit
            <ArrowRightIcon data-icon="inline-end" />
          </Link>
          <p className="mt-3 text-sm text-brand-muted">
            No SEO knowledge needed. Nothing changes on Google without your approval.
          </p>
        </div>

        <div className="reveal rounded-[2rem] border border-line bg-card p-6 shadow-[0_40px_80px_-48px_rgba(41,112,246,0.8)] md:p-9">
          <p className="text-xs font-medium tracking-[0.16em] text-brand-muted uppercase">
            What the free audit looks at
          </p>
          <ul className="mt-5 flex flex-col gap-3">
            {checks.map((item) => (
              <li key={item} className="flex items-center gap-3 rounded-2xl bg-paper-deep p-3.5 text-sm text-ink">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-white">
                  <CheckIcon className="size-4" />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-xs text-brand-muted">
            Where the audit cannot measure something yet, it says so instead of guessing.
          </p>
        </div>
      </Container>
    </section>
  );
}
