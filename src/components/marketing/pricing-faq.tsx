import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Container } from "@/components/layout/container";

const faqs = [
  {
    q: "Which plan should I start with?",
    a: "If you already have a website and want more calls and visits from Google, start with Essentials. If you have no website, start with Website + Google profile and move to a monthly plan after. Growth is for a business that also wants its website measured and improved every month.",
  },
  {
    q: "Do I have to approve everything?",
    a: "Yes. FoundNearBy prepares posts, replies, photos and profile changes, and you approve them before they reach your Google profile. The one exception is replies to 4 and 5 star reviews, which can go out on their own only if you switch that on. Replies to 1 to 3 star reviews always wait for you.",
  },
  {
    q: "What does “Coming soon” mean?",
    a: "The feature or plan is not built yet. Essentials is open to early customers today, starting with the free audit. The website plans and the Growth plan open as each part is finished, and we show them now so you can see where FoundNearBy is going.",
  },
  {
    q: "What are AEO and GEO?",
    a: "AEO (answer engine optimisation) and GEO (generative engine optimisation) are the work of making your website clear and well structured, so that search answer boxes and AI assistants can find your facts and quote them. We describe the work we do; nobody can promise where an AI assistant will mention you.",
  },
  {
    q: "Will you promise me a ranking?",
    a: "No. Nobody controls Google's ranking. FoundNearBy keeps your profile complete, active and well looked after, and shows you what changed and what to fix next.",
  },
  {
    q: "What currency are the prices in?",
    a: "US dollars. They do not include any sales tax or VAT that may apply where you live.",
  },
  {
    q: "Do I need a website for Growth?",
    a: "Yes. Growth measures and improves your website, so it needs one: the one we build in the Website plans, or your own.",
  },
] as const;

/** Questions people ask about the plans, answered plainly. Static text only. */
export function PricingFaq() {
  return (
    <section className="border-b border-line bg-paper-deep py-20 md:py-24">
      <Container className="grid gap-10 md:grid-cols-[0.85fr_1.15fr] md:gap-20">
        <div>
          <p className="text-sm font-medium tracking-[0.18em] text-brand-muted uppercase">
            Questions
          </p>
          <h2 className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-tight text-ink md:text-5xl">
            About the plans.
          </h2>
        </div>
        <Accordion className="w-full">
          {faqs.map((item) => (
            <AccordionItem key={item.q} value={item.q} className="border-line py-1">
              <AccordionTrigger className="py-4 font-display text-base font-semibold text-ink hover:no-underline md:text-lg">
                {item.q}
              </AccordionTrigger>
              <AccordionContent className="text-brand-muted">
                <p>{item.a}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </section>
  );
}
