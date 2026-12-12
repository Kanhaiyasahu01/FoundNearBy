import { ArrowRightIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import { DemoButton } from "@/components/auth/demo-button";
import { HeroVideo } from "@/components/marketing/hero-video";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/layout/container";
import { cn } from "@/lib/utils";

const trustPoints = [
  "You approve every change before it reaches Google",
  "Replies in your voice, in English, Hindi or Hinglish",
  "Starts with a free audit of your profile",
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
 * The first screen: what FoundNearBy is, what it does for the owner, and two ways forward (a free
 * audit, or the prices). The card beside it is an illustration of a week with the product, labelled
 * as a sample so it is never read as a real score or a ranking promise.
 */
export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-line bg-paper">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(214,242,106,0.35),transparent_50%),radial-gradient(ellipse_at_bottom_left,rgba(22,53,40,0.08),transparent_45%)]" />

      <Container className="relative grid gap-12 pt-24 pb-16 md:grid-cols-[1.05fr_0.95fr] md:items-center md:gap-16 md:pt-32 md:pb-24">
        <div className="hero-rise">
          <Badge className="border-0 bg-brand px-3 py-1 text-lime">
            For local businesses that are great offline
          </Badge>

          <h1 className="mt-6 font-display text-4xl leading-[1.05] font-semibold tracking-tight text-ink sm:text-5xl md:text-6xl">
            Customers ask AI. Will they find you?
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-brand-muted md:text-lg">
            People now ask Google and AI tools like ChatGPT where to go. Great local businesses with a
            quiet online profile get skipped. FoundNearBy keeps your Google profile complete, active
            and well reviewed, so you are easier to find and choose. You approve each change in one
            tap.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <DemoButton className="sm:w-auto" />
            <Link
              href="/login"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-12 rounded-full border-ink/15 bg-card/70 px-6 text-sm font-semibold text-ink hover:bg-card"
              )}
            >
              Get my free audit
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </div>

          <ul className="mt-8 flex flex-col gap-2.5">
            {trustPoints.map((point) => (
              <li key={point} className="flex items-start gap-2 text-sm text-brand-muted">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-ink" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <aside
          className="hero-rise hero-rise-delay-1 rounded-[1.5rem] border border-line bg-card p-5 shadow-[0_24px_80px_-40px_rgba(11,31,23,0.45)] md:p-6"
          aria-label="Example of a week with FoundNearBy"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium tracking-[0.16em] text-brand-muted uppercase">
                Your week with FoundNearBy
              </p>
              <p className="mt-1 font-display text-lg font-semibold text-ink">
                Local Visibility Score
              </p>
            </div>
            <div className="rounded-2xl bg-brand px-3 py-2 text-center">
              <p className="font-display text-2xl font-semibold text-lime">82</p>
              <p className="text-[10px] tracking-wide text-white/60 uppercase">/ 100</p>
            </div>
          </div>

          <ul className="mt-5 flex flex-col gap-2.5">
            {weeklyHabits.map((habit) => (
              <li key={habit.label} className="flex items-center gap-3 text-sm text-ink">
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border",
                    habit.done ? "border-transparent bg-lime text-accent-ink" : "border-line bg-paper"
                  )}
                  aria-hidden="true"
                >
                  {habit.done ? <CheckIcon className="size-3" /> : null}
                </span>
                <span className={habit.done ? "text-brand-muted line-through" : "font-medium"}>
                  {habit.label}
                </span>
                <span className="sr-only">{habit.done ? "done" : "to do"}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 border-t border-line pt-5">
            <p className="text-xs font-medium tracking-[0.16em] text-brand-muted uppercase">
              Ready for your OK
            </p>
            <ul className="mt-3 flex flex-col gap-3">
              {readyForOk.map((item) => (
                <li
                  key={item.text}
                  className="flex items-start gap-3 rounded-xl bg-paper-deep px-3.5 py-3 text-sm text-ink"
                >
                  <span className="mt-0.5 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-lime">
                    {item.kind}
                  </span>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-brand-muted">
              Illustrative sample, not a live score or a ranking promise.
            </p>
          </div>
        </aside>
      </Container>

      <Container className="relative flex justify-center empty:hidden [&:has(video)]:pb-16">
        <HeroVideo />
      </Container>
    </section>
  );
}
