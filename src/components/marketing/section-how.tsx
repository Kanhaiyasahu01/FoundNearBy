import { Container } from "@/components/layout/container";

const steps = [
  {
    number: "01",
    title: "Start with a free audit",
    copy: "Tell us about your business and see how complete your profile is and what to fix first.",
  },
  {
    number: "02",
    title: "Connect your Google profile",
    copy: "Sign in with your Google account in one click. Nothing changes on Google until you approve it.",
  },
  {
    number: "03",
    title: "FoundNearBy prepares the work",
    copy: "Every week it writes replies and posts, schedules photos and drafts profile improvements. You see it all in a simple list, ready for your OK.",
  },
  {
    number: "04",
    title: "Approve in one tap, then we check it landed",
    copy: "Approved changes go to Google, and FoundNearBy reads them back to confirm they are live. Your activity log shows what was done.",
  },
] as const;

/** The four steps, as cards that stack as the page scrolls. */
export function SectionHow() {
  return (
    <section id="how-it-works" className="bg-brand py-20 text-white md:py-28">
      <Container>
        <p className="text-sm font-semibold text-lime">How it works</p>
        <h2 className="poster mt-3 text-6xl md:text-8xl">
          You approve. <span className="block text-lime">We do the work.</span>
        </h2>

        <ol className="mt-12 flex flex-col gap-5">
          {steps.map((step, index) => (
            <li
              key={step.number}
              style={{ top: `${6 + index * 1.25}rem` }}
              className="sticky grid gap-4 rounded-[2rem] border border-white/10 bg-brand-soft p-6 shadow-[0_-20px_40px_-30px_rgba(0,0,0,0.8)] md:grid-cols-[10rem_1fr_1.2fr] md:items-center md:gap-10 md:p-10"
            >
              <span className="poster text-7xl text-lime md:text-9xl">{step.number}</span>
              <h3 className="font-display text-2xl font-semibold tracking-tight md:text-4xl">{step.title}</h3>
              <p className="max-w-xl text-base leading-relaxed text-white/75">{step.copy}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
