import { existsSync } from "node:fs";
import path from "node:path";

const VIDEO = "/hero.mp4";
const POSTER = "/hero-poster.jpg";

/**
 * The story video in the hero: a customer asks an AI, walks to the shop it names, and the shop next door wonders why.
 * Shows nothing until `public/hero.mp4` exists, so there is never an empty player. Prompts: docs/hero-video-prompt.md.
 */
export function HeroVideo() {
  const inPublic = (file: string) => existsSync(path.join(process.cwd(), "public", file));
  if (!inPublic(VIDEO)) return null;
  return (
    <video
      className="hero-rise hero-rise-delay-1 mt-12 aspect-video w-full max-w-3xl rounded-[1.75rem] border border-white/20 bg-black/20 object-cover shadow-[0_40px_100px_-40px_rgba(2,12,48,0.8)]"
      src={VIDEO}
      poster={inPublic(POSTER) ? POSTER : undefined}
      autoPlay
      muted
      loop
      playsInline
      controls
      aria-label="A customer asks an AI for a bakery nearby and goes to the one it names first, while the shop next door wonders why"
    />
  );
}
