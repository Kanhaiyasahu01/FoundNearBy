import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Container } from "@/components/layout/container";
import { formatInr, planById } from "@/server/pricing/plans";

const faqs = [
  {
    q: "What is FoundNearBy?",
    a: "FoundNearBy keeps your Google Business Profile accurate, active and trusted, so nearby customers can find and choose you. Every week it replies to your reviews, writes and schedules posts, adds your photos, keeps your profile complete and helps you ask for more reviews. You approve each change before it goes to Google.",
  },
  {
    q: "Who is it for?",
    a: "Every local business that customers look for on Google, Maps or AI assistants: restaurants, clinics, salons, gyms, home services, shops, schools and professionals. If you have a Google Business Profile, or want one, and no time to keep it active, it is for you.",
  },
  {
    q: "Do I have to approve everything?",
    a: "Yes. FoundNearBy prepares the work and you approve it first. The one exception is replies to 4 and 5 star reviews, which can go out on their own only if you switch that on. Replies to 1 to 3 star reviews always wait for you.",
  },
  {
    q: "Do I need SEO or technical skills?",
    a: "No. You see a short list of things ready for your OK, and a weekly plan of what to do next. FoundNearBy handles the rest.",
  },
  {
    q: "What does it cost?",
    a: `Monthly plans start at ${formatInr(planById("essentials").priceInr)} a month, with no setup fee. See the pricing page for every plan and what is included.`,
  },
  {
    q: "Which languages does it write in?",
    a: "Replies follow the language your customer wrote in, including Hindi and Hinglish, and sound like you: you set a tone, a sign-off and a few favourite words once.",
  },
  {
    q: "Does FoundNearBy guarantee rankings or leads?",
    a: "No. Nobody controls Google's ranking, and we do not promise results. We keep your profile complete, active and well looked after, and show you what was done and what changed.",
  },
  {
    q: "Is it only for Google?",
    a: "Today FoundNearBy manages your Google Business Profile. Website and analytics plans are coming, and the pricing page shows what is available now and what is coming soon.",
  },
] as const;

/** Questions a business owner asks before starting, answered plainly. */
export function SectionFaq() {
  return (
    <section id="faq" className="bg-paper py-20 md:py-28">
      <Container className="grid gap-10 md:grid-cols-[0.85fr_1.15fr] md:gap-16">
        <div>
          <p className="text-sm font-semibold text-accent-ink dark:text-lime">FAQ</p>
          <h2 className="poster mt-3 text-6xl text-ink md:text-7xl">Straight answers.</h2>
        </div>

        <Accordion className="flex w-full flex-col gap-3">
          {faqs.map((item) => (
            <AccordionItem key={item.q} value={item.q} className="rounded-3xl border border-line bg-card px-5 py-1 not-last:border-b">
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
