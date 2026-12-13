import { CheckIcon } from "lucide-react";
import { PillLink } from "@/components/marketing/pill-link";
import { Container } from "@/components/layout/container";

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
    <section id="audit" className="bg-paper px-3 md:px-6">
      <div className="rounded-[2.5rem] bg-lime py-16 text-brand md:py-24">
        <Container className="grid gap-12 md:grid-cols-[1.05fr_0.95fr] md:items-center md:gap-16">
          <div>
            <p className="text-sm font-semibold">Free, and takes a few minutes</p>
            <h2 className="poster mt-3 text-6xl md:text-8xl">See what customers see.</h2>
            <p className="mt-6 max-w-xl text-base leading-relaxed md:text-lg">
              Start with a free audit and find what stops nearby customers from choosing you. When you connect your Google profile, FoundNearBy goes further: a Local
              Visibility Score from your live Google profile and a weekly plan of what to fix.
            </p>
            <PillLink href="/login" tone="forest" className="mt-8">
              Get my free audit
            </PillLink>
            <p className="mt-3 text-sm">No SEO knowledge needed. Nothing changes on Google without your approval.</p>
          </div>

          <div className="rounded-[2rem] bg-white p-6 text-[#0b1f17] md:p-8">
            <p className="text-sm font-semibold">What the free audit looks at</p>
            <ul className="mt-5 flex flex-col">
              {checks.map((item) => (
                <li key={item} className="flex items-start gap-3 border-t border-black/10 py-4 text-base">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-lime">
                    <CheckIcon className="size-3.5" aria-hidden />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="text-xs text-[#4b6157]">Where the audit cannot measure something yet, it says so instead of guessing.</p>
          </div>
        </Container>
      </div>
    </section>
  );
}
