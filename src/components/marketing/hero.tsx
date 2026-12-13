import { CheckIcon } from "lucide-react";
import { DemoButton } from "@/components/auth/demo-button";
import { HeroStory } from "@/components/marketing/hero-story";
import { PillLink } from "@/components/marketing/pill-link";
import { Container } from "@/components/layout/container";

const trustPoints = ["You approve every change", "English, Hindi or Hinglish", "Free audit to start"] as const;

/** The first screen: one promise, two ways in, and the story behind it. */
export function Hero() {
  return (
    <section className="relative overflow-hidden bg-brand text-white">
      <HeroStory />

      <Container className="pointer-events-none relative pt-6 pb-20 lg:flex lg:min-h-[clamp(40rem,100svh,60rem)] lg:items-center lg:pt-28 lg:pb-24">
        <div className="hero-rise pointer-events-auto lg:max-w-[35rem]">
          <p className="w-fit rounded-full border border-white/15 px-4 py-1.5 text-xs font-semibold text-lime">
            For every local business
          </p>

          <h1 className="poster mt-5 text-[clamp(2.75rem,10vw,4rem)]">
            <span className="block">They’re not better than you.</span>{" "}
            <span className="block text-lime">Just easier to find.</span>
          </h1>

          <p className="mt-5 max-w-md text-base leading-relaxed text-white/80 md:text-lg">
            Customers ask Google and AI where to go. FoundNearBy keeps your Google profile accurate, active and trusted, so
            you can rank higher and get chosen.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <DemoButton className="sm:w-auto" />
            <PillLink href="/login" tone="outline">
              Get my free audit
            </PillLink>
          </div>

          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
            {trustPoints.map((point) => (
              <li key={point} className="flex items-center gap-2 text-sm text-white/75">
                <CheckIcon className="size-4 text-lime" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </Container>

      {/* A soft wave into the next section, filled with that section's colour. */}
      <svg
        aria-hidden
        viewBox="0 0 1440 96"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 -bottom-px h-10 w-full text-paper lg:h-24"
      >
        <path fill="currentColor" d="M0 48C240 96 480 96 720 60S1200 0 1440 40V96H0Z" />
      </svg>
    </section>
  );
}
