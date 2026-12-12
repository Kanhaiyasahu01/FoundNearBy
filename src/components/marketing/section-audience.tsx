import { CheckIcon } from "lucide-react";
import { Container } from "@/components/layout/container";

const audiences = [
  "Restaurants, cafés and bakeries",
  "Clinics, dentists and physiotherapists",
  "Salons, gyms and spas",
  "Home services: plumbers, electricians, repair and cleaning",
  "Shops and local retail",
  "Coaching centres, tutors and schools",
  "Lawyers, accountants and consultants",
] as const;

const signs = [
  "You have a Google Business Profile, or want one, but no time to keep it active",
  "You get few reviews, or reply to them late",
  "You post rarely or never, and your photos are old",
  "You want an agency's results without an agency's monthly bill",
  "You want to see and approve what is done in your name",
] as const;

/** Who FoundNearBy is for: the kinds of business in large type, and the signs that it fits. */
export function SectionAudience() {
  return (
    <section className="bg-paper py-20 md:py-28">
      <Container>
        <p className="text-sm font-semibold text-accent-ink dark:text-lime">Who it is for</p>
        <h2 className="poster mt-3 max-w-4xl text-6xl text-ink md:text-8xl">Local businesses that win on Google.</h2>

        <ul className="mt-10 flex flex-wrap gap-3">
          {audiences.map((item) => (
            <li key={item} className="rounded-full border border-line bg-card px-5 py-3 text-sm font-semibold text-ink md:text-base">
              {item}
            </li>
          ))}
        </ul>

        <div className="mt-12 rounded-[2rem] bg-lime p-6 text-brand md:p-10">
          <h3 className="poster text-4xl md:text-6xl">Is this you?</h3>
          <ul className="mt-6 grid gap-x-10 gap-y-4 md:grid-cols-2">
            {signs.map((item) => (
              <li key={item} className="flex gap-3 border-t border-brand/20 pt-4 text-base font-medium">
                <CheckIcon className="mt-1 size-4 shrink-0" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
