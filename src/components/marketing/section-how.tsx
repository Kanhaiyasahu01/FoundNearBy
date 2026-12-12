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
    <section id="how-it-works" className="border-b border-line bg-paper-deep py-24 md:py-28">
      <Container>
        <p className="text-sm font-medium tracking-[0.18em] text-brand-muted uppercase">
          How it works
        </p>
        <h2 className="mt-3 max-w-3xl font-display text-4xl leading-[1.05] font-semibold tracking-tight text-ink md:text-5xl">
          You approve. FoundNearBy does the work.
        </h2>

        <ol className="mt-14 flex flex-col">
          {steps.map((step) => (
            <li
              key={step.number}
              className="grid gap-3 border-t border-line py-8 md:grid-cols-[6rem_1fr_1.3fr] md:gap-10 md:py-10"
            >
              <span className="font-display text-3xl font-semibold text-ink/20 md:text-4xl">
                {step.number}
              </span>
              <h3 className="font-display text-2xl font-semibold tracking-tight text-ink md:text-3xl">
                {step.title}
              </h3>
              <p className="max-w-xl text-base leading-relaxed text-brand-muted md:text-lg">
                {step.copy}
              </p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
