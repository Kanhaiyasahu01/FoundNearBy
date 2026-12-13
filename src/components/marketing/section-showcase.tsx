import { PlayIcon, StarIcon } from "lucide-react";
import { Container } from "@/components/layout/container";
import { cn } from "@/lib/utils";

/** Sample posters in the styles the studio makes. The words are invented and the section says so. */
const posters = [
  { line: "Cake was fresh and on time.", business: "Sample bakery", skin: "bg-brand text-white", video: false },
  { line: "So gentle with my daughter.", business: "Sample clinic", skin: "bg-lime text-brand", video: true },
  { line: "Best filter coffee in the lane.", business: "Sample café", skin: "bg-[#8a3b12] text-white", video: false },
  { line: "Fixed my phone the same day.", business: "Sample repair shop", skin: "bg-white text-[#0b1f17] border border-black/10", video: true },
  { line: "Stitched perfectly, first time.", business: "Sample tailor", skin: "bg-[#0f4c3a] text-white", video: false },
  { line: "Friendly staff, fair price.", business: "Sample salon", skin: "bg-[#163528] text-lime", video: true },
] as const;

/** One big statement that stays put while the wall of posters scrolls past it. */
export function SectionShowcase() {
  return (
    <section className="bg-paper py-20 md:py-28">
      <Container className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <h2 className="poster text-6xl text-ink md:text-8xl">
            One review. <span className="block">A poster.</span>
            <span className="block w-fit rounded-2xl bg-lime px-3 text-brand">A video.</span>
          </h2>
          <p className="mt-6 max-w-md text-base leading-relaxed text-brand-muted md:text-lg">
            Reviews build trust. Turn a happy customer&apos;s words into something to share on WhatsApp and Instagram. Sample
            posters shown.
          </p>
        </div>

        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {posters.map((poster, index) => (
            <li
              key={poster.business}
              className={cn("relative flex aspect-[9/15] flex-col justify-between rounded-3xl p-4", poster.skin, index % 3 === 1 && "sm:translate-y-8")}
            >
              <span className="flex gap-0.5 text-amber-400">
                {[0, 1, 2, 3, 4].map((i) => (
                  <StarIcon key={i} className="size-4 fill-current" aria-hidden />
                ))}
              </span>
              <span className="poster text-2xl md:text-3xl">“{poster.line}”</span>
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase opacity-70">{poster.business}</span>
                {poster.video ? (
                  <span aria-label="Video" className="grid size-8 shrink-0 place-items-center rounded-full bg-black/55 text-white">
                    <PlayIcon className="size-3.5 fill-current" />
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
