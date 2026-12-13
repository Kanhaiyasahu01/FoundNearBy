import { existsSync } from "node:fs";
import path from "node:path";
import Image from "next/image";
import { cn } from "@/lib/utils";

const BUBBLE = "rounded-3xl rounded-br-md bg-white text-brand";
const STICKER = "rounded-2xl bg-lime text-brand";
const GLASS = "rounded-3xl border border-white/20 bg-black/55 text-white backdrop-blur-md";

/**
 * The four scenes, in order. Captions are real text, so they are sharp and translatable; each has its own look and
 * place, on the side the headline does not use. `frame` and `focus` keep
 * the faces clear of the headline and in view when the picture is cropped.
 */
const SCENES = [
  {
    name: "1",
    kicker: "7:30 pm",
    caption: "“Best food near me?”",
    look: BUBBLE,
    place: "bottom-4 left-3 -rotate-2 lg:left-auto lg:right-[3%] lg:bottom-[13%]",
    frame: "lg:left-0",
    focus: "object-[86%_20%] lg:object-center",
    alt: "A woman stops on an evening street and searches on her phone for a place to eat",
  },
  {
    name: "2",
    kicker: "Ravi’s door, 3 steps away",
    caption: "She never saw you.",
    look: STICKER,
    place: "bottom-4 left-3 rotate-2 lg:bottom-[20%] lg:right-auto lg:left-[52%]",
    frame: "lg:left-[22%]",
    focus: "object-center lg:object-[22%_50%]",
    alt: "She follows the place her phone shows first and walks past a small eatery",
  },
  {
    name: "3",
    kicker: "Meanwhile, next door",
    caption: "A queue. Not for you.",
    look: GLASS,
    place: "bottom-4 right-3 -rotate-1 lg:right-[3%] lg:bottom-[11.5%]",
    frame: "lg:left-0",
    focus: "object-[90%_30%] lg:object-center",
    alt: "The small eatery’s owner looks at his phone while a queue forms next door",
  },
  {
    name: "4",
    kicker: "With FoundNearBy",
    caption: "Now she finds you.",
    look: STICKER,
    place: "right-3 bottom-4 -rotate-2 lg:right-[5%] lg:bottom-[22%]",
    frame: "lg:left-[22%]",
    focus: "object-center lg:object-left",
    alt: "His shop is busy and bright, and the woman is eating there",
  },
] as const;

/**
 * The hero story: four pictures behind the headline that crossfade with a slow zoom, about 12 seconds in a loop. No
 * video and no script (CSS only, see `.story-*` in globals.css). Above the text on phones; behind it, fading to the
 * brand colour on the left, on wide screens. Shows nothing until the four pictures are in `public/hero-frames/`
 * (`node scripts/hero-frames.mjs`; prompt: docs/hero-video-prompt.md).
 */
export function HeroStory() {
  if (!SCENES.every((scene) => existsSync(path.join(process.cwd(), "public", "hero-frames", `${scene.name}.webp`)))) return null;
  return (
    <figure
      className="story relative h-[clamp(18rem,90vw,30rem)] overflow-hidden lg:absolute lg:inset-0 lg:h-auto"
      aria-label="A customer picks the shop that is easier to find"
    >
      {SCENES.map((scene, index) => (
        <div key={scene.name} className="story-scene absolute inset-0" style={{ animationDelay: `${index * 3 - 0.4}s` }}>
          <div className={cn("absolute inset-0 overflow-hidden", scene.frame)}>
            <picture>
              <source media="(max-width: 1023px)" srcSet={`/hero-frames/${scene.name}-small.webp`} />
              <Image
                src={`/hero-frames/${scene.name}.webp`}
                alt={scene.alt}
                fill
                loading="eager"
                decoding="sync"
                fetchPriority={index === 0 ? "high" : "auto"}
                // Already compressed by the script; compressing again would soften it.
                unoptimized
                className={`story-picture object-cover ${scene.focus}`}
                style={{ animationDelay: `${index * 3 - 0.4}s` }}
              />
            </picture>
            {/* A green fade on the left, only as far as the words need. */}
            <div aria-hidden className="absolute inset-y-0 -left-0.5 hidden w-[52%] bg-gradient-to-r from-brand via-brand/60 to-transparent lg:block" />
          </div>
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-brand to-transparent lg:h-1/4" />
          <div className={cn("absolute w-fit max-w-[75%] lg:max-w-sm", scene.place)}>
            <div
              className={cn("story-caption px-4 py-3 shadow-[0_18px_45px_-12px_rgba(0,0,0,0.6)] lg:px-6 lg:py-4", scene.look)}
              style={{ animationDelay: `${index * 3 - 0.4}s` }}
            >
              <p className="text-[11px] font-bold tracking-wider uppercase opacity-70 lg:text-xs">{scene.kicker}</p>
              <p className="poster mt-1 text-2xl lg:text-4xl">{scene.caption}</p>
            </div>
          </div>
        </div>
      ))}
      <label className="absolute top-24 right-4 cursor-pointer lg:top-28 rounded-full bg-black/55 px-4 py-2 text-xs font-semibold text-white has-focus-visible:outline-2 has-focus-visible:outline-lime motion-reduce:hidden lg:right-10">
        <input type="checkbox" className="peer sr-only" />
        <span className="peer-checked:hidden">Pause</span>
        <span className="hidden peer-checked:inline">Play</span>
      </label>
    </figure>
  );
}
