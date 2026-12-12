import { StarIcon } from "lucide-react";
import { Container } from "@/components/layout/container";

/** Sample posters in the styles the studio makes. The words are invented and the section says so. */
const posters = [
  { line: "The cake was fresh and on time.", business: "Sample bakery", tone: "from-[#163528] to-[#0b1f17]" },
  { line: "So gentle with my daughter.", business: "Sample clinic", tone: "from-[#0f4c3a] to-[#04211a]" },
  { line: "Best filter coffee in the lane.", business: "Sample café", tone: "from-[#8a3b12] to-[#2b0f06]" },
  { line: "Fixed my phone the same day.", business: "Sample repair shop", tone: "from-[#4338ca] to-[#14103f]" },
  { line: "Stitched perfectly, first time.", business: "Sample tailor", tone: "from-[#9d174d] to-[#2d0616]" },
] as const;

function Posters({ hidden }: { hidden: boolean }) {
  return (
    <ul className="flex gap-4 pr-4" aria-hidden={hidden || undefined}>
      {posters.map((poster) => (
        <li
          key={poster.business}
          className={`flex aspect-[9/14] w-56 shrink-0 flex-col justify-between rounded-3xl bg-gradient-to-b ${poster.tone} p-5 text-center text-white md:w-64`}
        >
          <span className="flex justify-center gap-1 pt-6 text-amber-300">
            {[0, 1, 2, 3, 4].map((i) => (
              <StarIcon key={i} className="size-5 fill-current" aria-hidden />
            ))}
          </span>
          <span className="font-display text-3xl font-semibold">“{poster.line}”</span>
          <span className="text-xs font-semibold tracking-[0.14em] text-white/70 uppercase">{poster.business}</span>
        </li>
      ))}
    </ul>
  );
}

/** A moving strip of review posters, straight after the hero. */
export function SectionShowcase() {
  return (
    <section className="border-b border-line bg-paper py-20 md:py-24">
      <Container className="text-center">
        <h2 className="mx-auto max-w-3xl font-display text-4xl leading-[1.05] font-semibold tracking-tight text-ink md:text-5xl">
          One review. A poster and a video.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-base text-brand-muted">
          Turn a happy customer&apos;s words into something to share on WhatsApp and Instagram. Sample posters below.
        </p>
      </Container>
      <div className="marquee mt-12">
        <div className="marquee-track">
          <Posters hidden={false} />
          <Posters hidden />
        </div>
      </div>
    </section>
  );
}
