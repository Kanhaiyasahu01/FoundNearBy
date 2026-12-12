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
    <section className="bg-paper py-20 md:py-28">
      <Container className="grid gap-14 md:grid-cols-2 md:gap-20">
        <div className="reveal">
          <p className="text-sm font-semibold tracking-[0.18em] text-primary uppercase">
            Who it is for
          </p>
          <h2 className="poster mt-3 text-5xl text-ink md:text-7xl">
            Local businesses that <span className="text-gradient">win on Google.</span>
          </h2>
          <p className="mt-5 text-base leading-relaxed text-brand-muted md:text-lg">
            If people find you by searching on Google or Maps, and then call, visit or message you,
            your Google profile is your shop window. FoundNearBy keeps it open and tidy.
          </p>
          <ul className="mt-8 flex flex-wrap gap-2.5">
            {audiences.map((item) => (
              <li key={item} className="rounded-full border border-line bg-card px-4 py-2.5 text-sm font-medium text-ink shadow-sm">
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="reveal h-fit rounded-[2rem] bg-gradient-to-b from-[#0a2463] via-[#1d55d4] to-[#5b95f9] p-6 text-white md:p-9">
          <p className="text-sm font-semibold tracking-[0.18em] text-white/70 uppercase">
            Is this you?
          </p>
          <h2 className="poster mt-3 text-4xl md:text-5xl">
            Busy running the business, with a profile that needs weekly care.
          </h2>
          <ul className="mt-7 flex flex-col gap-3">
            {signs.map((item) => (
              <li
                key={item}
                className="glass flex gap-3 rounded-2xl p-4 text-sm md:text-base"
              >
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-white" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
