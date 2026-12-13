import { CheckIcon } from "lucide-react";
import { DemoButton } from "@/components/auth/demo-button";
import { HeroStory } from "@/components/marketing/hero-story";
import { PillLink } from "@/components/marketing/pill-link";
import { Container } from "@/components/layout/container";

/** The promises that take turns under the headline, three seconds each (see `.ticker` in globals.css). */
const promises = [
  "Get found. Get chosen.",
  "2-minute set-up. We do the rest.",
  "Replies in your customer’s language.",
  "Your Google profile, kept active.",
] as const;

const trustPoints = ["You approve every change", "Hindi, Tamil, Marathi and more", "Free audit to start"] as const;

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

          <ul className="ticker mt-5 grid font-display text-xl font-semibold text-white md:text-2xl">
            {promises.map((promise, index) => (
              <li key={promise} className="ticker-line col-start-1 row-start-1 flex items-center gap-3" style={{ animationDelay: `${index * 3}s` }}>
                <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-lime" />
                {promise}
              </li>
            ))}
          </ul>

          <p className="mt-3 max-w-md text-base leading-relaxed text-white/80 md:text-lg">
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
