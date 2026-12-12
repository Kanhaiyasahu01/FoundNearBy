import { ClockIcon, MailIcon, MapPinIcon, MessageCircleIcon, PhoneIcon, StarIcon } from "lucide-react";
import type { TemplateId } from "@/server/sites/model";
import type { SiteView } from "@/server/sites/store";

/** How a template looks. Fixed colours: a published site never follows the visitor's app theme. */
type Look = {
  page: string;
  hero: string;
  heroAlign: string;
  heading: string;
  accentText: string;
  muted: string;
  card: string;
  primary: string;
  secondary: string;
  band: string;
};

const LOOKS: Record<TemplateId, Look> = {
  sky: {
    page: "bg-[#f5f7fb] text-[#14161c]",
    hero: "bg-gradient-to-b from-[#0a2463] via-[#1d55d4] to-[#5b95f9] text-white",
    heroAlign: "items-center text-center",
    heading: "poster",
    accentText: "text-[#2970f6]",
    muted: "text-[#667085]",
    card: "rounded-3xl bg-white shadow-[0_20px_50px_-30px_rgba(41,112,246,0.6)]",
    primary: "rounded-full bg-white text-[#0a2f86]",
    secondary: "rounded-full border border-white/40 bg-white/10 text-white",
    band: "bg-[#0a2463] text-white",
  },
  warm: {
    page: "bg-[#fbf3e6] text-[#3b2416]",
    hero: "bg-[#f3e2c7] text-[#3b2416]",
    heroAlign: "items-center text-center",
    heading: "font-serif font-bold tracking-tight",
    accentText: "text-[#b4511f]",
    muted: "text-[#7a5c47]",
    card: "rounded-2xl border border-[#e7d3b4] bg-[#fffaf1]",
    primary: "rounded-full bg-[#b4511f] text-white",
    secondary: "rounded-full border border-[#3b2416]/30 text-[#3b2416]",
    band: "bg-[#3b2416] text-[#fbf3e6]",
  },
  bold: {
    page: "bg-[#0c0c0c] text-white",
    hero: "bg-[radial-gradient(ellipse_at_top_right,rgba(215,255,63,0.28),transparent_60%)] text-white",
    heroAlign: "items-start text-left",
    heading: "poster",
    accentText: "text-[#d7ff3f]",
    muted: "text-[#a3a3a3]",
    card: "rounded-none border-l-4 border-[#d7ff3f] bg-[#171717]",
    primary: "rounded-none bg-[#d7ff3f] text-black",
    secondary: "rounded-none border border-white/40 text-white",
    band: "bg-[#d7ff3f] text-black",
  },
  calm: {
    page: "bg-white text-[#10302c]",
    hero: "bg-[#eef8f6] text-[#10302c]",
    heroAlign: "items-start text-left",
    heading: "font-semibold tracking-tight",
    accentText: "text-[#0f766e]",
    muted: "text-[#52706c]",
    card: "rounded-2xl border border-[#d5ebe7] bg-white",
    primary: "rounded-xl bg-[#0f766e] text-white",
    secondary: "rounded-xl border border-[#0f766e]/30 text-[#0f766e]",
    band: "bg-[#0f766e] text-white",
  },
};

const digits = (value: string) => value.replace(/[^0-9]/g, "");

/**
 * A published one-page website. Sizes follow the box it is in (container queries are not needed: the preview
 * is an iframe, so it is a real narrow page).
 */
export function SitePage({ site }: { site: SiteView }) {
  const look = LOOKS[site.template];
  const { content, facts } = site;
  const call = facts.phone ? `tel:${facts.phone.replace(/\s+/g, "")}` : null;
  const chat = facts.whatsapp ?? facts.phone;
  const whatsapp = chat && digits(chat).length >= 10 ? `https://wa.me/${digits(chat)}` : null;
  const map = facts.addressLine ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${facts.businessName}, ${facts.addressLine}`)}` : null;
  const button = "inline-flex min-h-12 items-center justify-center gap-2 px-6 text-sm font-semibold";

  return (
    <div className={`min-h-screen ${look.page}`}>
      <header className={look.hero}>
        <div className={`mx-auto flex max-w-5xl flex-col gap-5 px-5 pt-6 pb-16 md:pb-24 ${look.heroAlign}`}>
          <p className="text-sm font-semibold tracking-wide">{facts.businessName}</p>
          <p className="mt-8 text-xs font-semibold tracking-[0.2em] uppercase opacity-75">
            {facts.category}
            {facts.city ? ` · ${facts.city}` : ""}
          </p>
          <h1 className={`max-w-3xl text-5xl leading-[1.02] md:text-7xl ${look.heading}`}>{content.headline}</h1>
          <p className="max-w-xl text-base leading-relaxed opacity-85 md:text-lg">{content.subheadline}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {call ? (
              <a href={call} className={`${button} ${look.primary}`}>
                <PhoneIcon className="size-4" aria-hidden /> Call now
              </a>
            ) : null}
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={`${button} ${look.secondary}`}>
                <MessageCircleIcon className="size-4" aria-hidden /> WhatsApp
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-16 px-5 py-16">
        <section>
          <h2 className={`text-3xl md:text-4xl ${look.heading} ${look.accentText}`}>About us</h2>
          <p className={`mt-4 max-w-2xl text-base leading-relaxed md:text-lg ${look.muted}`}>{content.about}</p>
        </section>

        {content.services.length > 0 ? (
          <section>
            <h2 className={`text-3xl md:text-4xl ${look.heading} ${look.accentText}`}>What we offer</h2>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {content.services.map((service) => (
                <li key={service.name} className={`p-5 ${look.card}`}>
                  <h3 className="text-lg font-semibold">{service.name}</h3>
                  {service.description ? <p className={`mt-2 text-sm leading-relaxed ${look.muted}`}>{service.description}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {facts.reviews.length > 0 ? (
          <section>
            <h2 className={`text-3xl md:text-4xl ${look.heading} ${look.accentText}`}>From our customers</h2>
            <ul className="mt-6 grid gap-4 md:grid-cols-3">
              {facts.reviews.map((review) => (
                <li key={review.text} className={`p-5 ${look.card}`}>
                  <span className="flex gap-0.5 text-amber-400" role="img" aria-label={`${review.stars} out of 5 stars`}>
                    {Array.from({ length: review.stars }, (_, i) => (
                      <StarIcon key={i} className="size-4 fill-current" aria-hidden />
                    ))}
                  </span>
                  <p className="mt-3 text-sm leading-relaxed">“{review.text}”</p>
                  <p className={`mt-3 text-xs ${look.muted}`}>Google review</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="grid gap-4 md:grid-cols-2">
          {facts.hours.length > 0 ? (
            <div className={`p-6 ${look.card}`}>
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <ClockIcon className={`size-5 ${look.accentText}`} aria-hidden /> Opening hours
              </h2>
              <ul className={`mt-3 flex flex-col gap-1 text-sm ${look.muted}`}>
                {facts.hours.map((row) => (
                  <li key={row}>{row}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className={`p-6 ${look.card}`}>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <MapPinIcon className={`size-5 ${look.accentText}`} aria-hidden /> Find us
            </h2>
            {facts.addressLine ? <p className={`mt-3 text-sm ${look.muted}`}>{facts.addressLine}</p> : null}
            {map ? (
              <a href={map} target="_blank" rel="noopener noreferrer" className={`mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline ${look.accentText}`}>
                Get directions
              </a>
            ) : null}
            {facts.email ? (
              <a href={`mailto:${facts.email}`} className="flex min-h-11 items-center gap-2 text-sm">
                <MailIcon className="size-4" aria-hidden /> {facts.email}
              </a>
            ) : null}
          </div>
        </section>
      </main>

      <footer className={`px-5 py-10 text-center ${look.band}`}>
        <p className={`text-3xl ${look.heading}`}>{facts.businessName}</p>
        {facts.phone ? <p className="mt-2 text-sm">{facts.phone}</p> : null}
        <p className="mt-4 text-xs opacity-60">Made with FoundNearBy</p>
      </footer>
    </div>
  );
}
