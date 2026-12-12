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

/** Who FoundNearBy is for: the kinds of business, and the signs that it fits. */
export function SectionAudience() {
  return (
    <section className="border-b border-line bg-paper py-24 md:py-28">
      <Container className="grid gap-14 md:grid-cols-2 md:gap-20">
        <div>
          <p className="text-sm font-medium tracking-[0.18em] text-brand-muted uppercase">
            Who it is for
          </p>
          <h2 className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-tight text-ink md:text-5xl">
            Local businesses that win customers through Google.
          </h2>
          <p className="mt-5 text-base leading-relaxed text-brand-muted md:text-lg">
            If people find you by searching on Google or Maps, and then call, visit or message you,
            your Google profile is your shop window. FoundNearBy keeps it open and tidy.
          </p>
          <ul className="mt-8 flex flex-col gap-3">
            {audiences.map((item) => (
              <li key={item} className="border-t border-line pt-3 text-sm text-ink md:text-base">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-sm font-medium tracking-[0.18em] text-brand-muted uppercase">
            Is this you?
          </p>
          <h2 className="mt-3 font-display text-3xl leading-tight font-semibold tracking-tight text-ink md:text-4xl">
            Busy running the business, with a profile that needs weekly care.
          </h2>
          <ul className="mt-8 flex flex-col gap-3">
            {signs.map((item) => (
              <li
                key={item}
                className="flex gap-3 border-t border-line pt-3 text-sm text-brand-muted md:text-base"
              >
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-lime" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
