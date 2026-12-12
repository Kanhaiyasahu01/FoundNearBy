import { ArrowRightIcon, CheckIcon, MessageSquareTextIcon, PhoneCallIcon, StarIcon } from "lucide-react";
import Link from "next/link";
import { DemoButton } from "@/components/auth/demo-button";
import { HeroRotatingWord } from "@/components/marketing/hero-rotating-word";
import { Container } from "@/components/layout/container";
import { cn } from "@/lib/utils";

const trustPoints = ["You approve every change", "Replies in English, Hindi or Hinglish", "Free audit to start"] as const;

/** Example notifications an owner might get. Decoration, and marked as examples. */
const toasts = [
  { icon: StarIcon, app: "New 5★ review", text: "Reply drafted, ready for your OK.", place: "top-28 left-[2%]", delay: "0s" },
  { icon: PhoneCallIcon, app: "Your week", text: "More people asked for directions.", place: "top-44 right-[2%]", delay: "1.5s" },
  { icon: MessageSquareTextIcon, app: "Post ready", text: "Weekend offer, waiting for you.", place: "bottom-40 left-[5%]", delay: "3s" },
] as const;

/** An illustrative week: what FoundNearBy tracks and what is waiting for the owner. */
const weeklyHabits = [
  { label: "Reply to new reviews", done: true },
  { label: "Ask a customer for a review", done: true },
  { label: "Add a photo", done: true },
  { label: "Post an update", done: false },
] as const;

const readyForOk = [
  { kind: "Reply", text: "Thank you, Maria, so glad the cake was fresh for the party." },
  { kind: "Post", text: "Weekend offer: 10% off all festival boxes." },
] as const;

/**
 * The first screen: one tall promise, two ways in (the live demo or a free audit), and a sample of a week with
 * the product, labelled so it is never read as a real score or a ranking promise.
 */
export function Hero() {
  return (
    <section className="hero-sky dark relative overflow-hidden bg-brand text-ink">
      {toasts.map((toast) => (
        <div
          key={toast.app}
          aria-hidden="true"
          className={cn("toast-float glass absolute hidden w-64 items-center gap-3 rounded-2xl p-3 text-left text-white xl:flex", toast.place)}
          style={{ animationDelay: toast.delay }}
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-[#1b55cc]">
            <toast.icon className="size-5" />
          </span>
          <span>
            <span className="block text-xs font-semibold">{toast.app} · example</span>
            <span className="block text-xs text-white/75">{toast.text}</span>
          </span>
        </div>
      ))}

      <Container className="relative flex flex-col items-center pt-28 pb-24 text-center md:pt-36">
        <div className="hero-rise flex flex-col items-center">
          <p className="glass rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide text-white">
            Google Business Profile management
          </p>

          <h1 className="poster mt-6 max-w-4xl text-[clamp(2.75rem,12vw,6.75rem)] text-white">
            {/* Screen readers get the whole sentence once; the moving words below are decoration. */}
            <span className="sr-only">
              More calls and visits from Google Search, Google Maps, ChatGPT, Claude and Google AI Mode, without doing the work
            </span>
            {/* The moving word has a line to itself, so the lines around it never shift as it changes. */}
            <span aria-hidden="true">
              <span className="block whitespace-nowrap">More calls</span>
              <span className="block whitespace-nowrap">and visits from</span>
              <span className="block">
                <HeroRotatingWord />
              </span>
              <span className="text-gradient-on-blue block whitespace-nowrap">without the work</span>
            </span>
          </h1>

          <p className="mt-6 max-w-2xl text-base leading-relaxed text-white/85 md:text-lg">
            FoundNearBy looks after your Google Business Profile every week. It replies to your reviews, writes posts, adds photos
            and keeps your profile complete. You approve each change in one tap.
          </p>

          <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <DemoButton className="w-full sm:w-auto" />
            <Link
              href="/login"
              className="glass inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full px-7 text-sm font-semibold text-white transition hover:bg-white/20 sm:w-auto"
            >
              Get my free audit
              <ArrowRightIcon className="size-4" />
            </Link>
          </div>

          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            {trustPoints.map((point) => (
              <li key={point} className="flex items-center gap-1.5 text-sm text-white/85">
                <CheckIcon className="size-4" />
                {point}
              </li>
            ))}
          </ul>
        </div>

        <aside
          className="hero-rise hero-rise-delay-1 mt-14 w-full max-w-xl rounded-[1.75rem] border border-line bg-card p-5 text-left shadow-[0_40px_100px_-40px_rgba(2,12,48,0.8)] md:p-7"
          aria-label="Example of a week with FoundNearBy"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium tracking-[0.16em] text-brand-muted uppercase">Your week with FoundNearBy</p>
              <p className="mt-1 font-display text-lg font-semibold text-ink">Local Visibility Score</p>
            </div>
            <div className="rounded-2xl bg-brand px-4 py-2 text-center">
              <p className="poster text-4xl text-white">82</p>
              <p className="text-[10px] tracking-wide text-white/70 uppercase">/ 100</p>
            </div>
          </div>

          <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {weeklyHabits.map((habit) => (
              <li key={habit.label} className="flex items-center gap-3 text-sm text-ink">
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border",
                    habit.done ? "border-transparent bg-lime text-accent-ink" : "border-line bg-paper-deep"
                  )}
                  aria-hidden="true"
                >
                  {habit.done ? <CheckIcon className="size-3" /> : null}
                </span>
                <span className={habit.done ? "text-brand-muted line-through" : "font-medium"}>{habit.label}</span>
                <span className="sr-only">{habit.done ? "done" : "to do"}</span>
              </li>
            ))}
          </ul>

          <div className="mt-5 border-t border-line pt-5">
            <p className="text-xs font-medium tracking-[0.16em] text-brand-muted uppercase">Ready for your OK</p>
            <ul className="mt-3 flex flex-col gap-3">
              {readyForOk.map((item) => (
                <li key={item.text} className="flex items-start gap-3 rounded-2xl bg-paper-deep px-3.5 py-3 text-sm text-ink">
                  <span className="mt-0.5 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-white">{item.kind}</span>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-brand-muted">Illustrative sample, not a live score or a ranking promise.</p>
          </div>
        </aside>
      </Container>
    </section>
  );
}
