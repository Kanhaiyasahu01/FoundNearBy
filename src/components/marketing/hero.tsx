import { CheckIcon, MessageSquareTextIcon, PhoneCallIcon, SparklesIcon, StarIcon } from "lucide-react";
import { DemoButton } from "@/components/auth/demo-button";
import { HeroVideo } from "@/components/marketing/hero-video";
import { PillLink } from "@/components/marketing/pill-link";
import { Container } from "@/components/layout/container";
import { cn } from "@/lib/utils";

const trustPoints = ["You approve every change", "English, Hindi or Hinglish", "Free audit to start"] as const;

/** Example notifications an owner might get. Decoration, hidden from screen readers. */
const notes = [
  { icon: StarIcon, title: "New 5★ review", text: "Reply ready for your OK", place: "-top-6 -right-2 lg:-right-10", delay: "0s" },
  { icon: PhoneCallIcon, title: "Your week", text: "More calls from Google", place: "top-1/2 -left-4 lg:-left-20", delay: "1.6s" },
  { icon: MessageSquareTextIcon, title: "Post ready", text: "Weekend offer", place: "-bottom-6 right-6", delay: "3s" },
] as const;

/** A made-up AI answer: the moment a customer chooses, and why the quiet profile is missed. */
const answers = [
  { place: "1", name: "Sample Bakery", detail: "4.8★ · 312 reviews · open now", you: true },
  { place: "2", name: "Another Bakery", detail: "4.4★ · 97 reviews", you: false },
  { place: "3", name: "Corner Cakes", detail: "4.2★ · 41 reviews", you: false },
] as const;

function AskedAi() {
  return (
    <figure className="relative mx-auto w-full max-w-md" aria-label="Example: a customer asks an AI for a bakery nearby">
      {notes.map((note) => (
        <div
          key={note.title}
          aria-hidden="true"
          style={{ animationDelay: note.delay }}
          className={cn("drift absolute z-10 hidden items-center gap-3 rounded-2xl bg-white p-3 pr-5 text-[#0b1f17] shadow-2xl sm:flex", note.place)}
        >
          <span className="grid size-10 place-items-center rounded-xl bg-lime">
            <note.icon className="size-5" />
          </span>
          <span>
            <span className="block text-xs font-bold">{note.title}</span>
            <span className="block text-xs text-[#4b6157]">{note.text}</span>
          </span>
        </div>
      ))}

      <div className="rounded-[2.25rem] border border-white/10 bg-white/[0.06] p-4 sm:p-6">
        <p className="ml-auto w-fit max-w-[85%] rounded-3xl rounded-br-md bg-lime px-4 py-3 text-sm font-medium text-brand">
          Best bakery near me for a birthday cake?
        </p>
        <p className="mt-5 flex items-center gap-2 text-sm font-semibold text-white">
          <SparklesIcon className="size-4 text-lime" aria-hidden />
          Here are three good choices
        </p>
        <ol className="mt-3 flex flex-col gap-2.5">
          {answers.map((answer) => (
            <li
              key={answer.name}
              className={cn("flex items-center gap-3 rounded-2xl p-3", answer.you ? "bg-white text-[#0b1f17]" : "bg-white/[0.08] text-white")}
            >
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold", answer.you ? "bg-brand text-lime" : "bg-white/10")}>
                {answer.place}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{answer.name}</span>
                <span className={cn("block truncate text-xs", answer.you ? "text-[#4b6157]" : "text-white/65")}>{answer.detail}</span>
              </span>
              {answer.you ? <span className="rounded-full bg-lime px-2.5 py-1 text-[11px] font-bold text-brand">You</span> : null}
            </li>
          ))}
        </ol>
        <figcaption className="mt-4 text-xs text-white/55">Illustration, not a real answer or a ranking promise.</figcaption>
      </div>
    </figure>
  );
}

/** The first screen: one tall promise, two ways in, and the moment the product is for. */
export function Hero() {
  return (
    <section className="relative overflow-hidden bg-brand text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_80%_35%,rgba(214,242,106,0.20),transparent_70%)]" />

      <Container className="relative grid gap-16 pt-28 pb-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-20 lg:pt-32 lg:pb-20">
        <div className="hero-rise">
          <p className="w-fit rounded-full border border-white/15 px-4 py-1.5 text-xs font-semibold text-lime">
            For local businesses that are great offline
          </p>

          <h1 className="poster mt-6 text-[clamp(3.25rem,11vw,6.25rem)]">
            <span className="block">Customers ask AI.</span>{" "}
            <span className="block text-lime">Will they find you?</span>
          </h1>

          <p className="mt-6 max-w-xl text-base leading-relaxed text-white/80 md:text-lg">
            People now ask Google and AI tools like ChatGPT where to go. FoundNearBy keeps your Google profile complete, active
            and well reviewed, so you are easier to find and choose. You approve each change in one tap.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <DemoButton className="sm:w-auto" />
            <PillLink href="/login" tone="outline">
              Get my free audit
            </PillLink>
          </div>

          <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2">
            {trustPoints.map((point) => (
              <li key={point} className="flex items-center gap-2 text-sm text-white/75">
                <CheckIcon className="size-4 text-lime" />
                {point}
              </li>
            ))}
          </ul>
        </div>

        <div className="hero-rise hero-rise-delay-1">
          <AskedAi />
        </div>
      </Container>

      <Container className="relative flex justify-center empty:hidden [&:has(video)]:pb-16">
        <HeroVideo />
      </Container>
    </section>
  );
}
