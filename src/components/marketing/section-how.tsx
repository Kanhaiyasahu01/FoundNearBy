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

/** The four steps from first visit to work done, in plain words. */
export function SectionHow() {
  return (
    <section id="how-it-works" className="bg-paper py-20 md:py-28">
      <Container>
        <div className="reveal text-center">
          <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">How it works</p>
          <h2 className="poster mx-auto mt-3 max-w-3xl text-5xl text-ink md:text-7xl">
            You approve. <span className="text-gradient">We do the work.</span>
          </h2>
        </div>

        {/* Each card sticks a little lower than the one before, so they stack as the page scrolls. */}
        <ol className="mx-auto mt-12 flex max-w-3xl flex-col gap-5">
          {steps.map((step, index) => (
            <li
              key={step.number}
              className="sticky rounded-[1.75rem] border border-line bg-card p-6 shadow-[0_-12px_40px_-28px_rgba(41,112,246,0.7)] md:p-9"
              style={{ top: `${6 + index * 1.25}rem` }}
            >
              <span className="poster text-gradient text-6xl md:text-7xl">{step.number}</span>
              <h3 className="mt-3 text-2xl font-semibold tracking-tight text-ink md:text-3xl">{step.title}</h3>
              <p className="mt-3 max-w-xl text-base leading-relaxed text-brand-muted md:text-lg">{step.copy}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
