import { ArrowRightIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import type { PerformanceStory } from "@/server/optimization/startup-insights-model";

const TONE_CLASS: Record<PerformanceStory["tone"], string> = {
  up: "border-lime/60 bg-lime/20",
  steady: "border-line bg-paper-deep/50",
  down: "border-amber-300/70 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30",
  building: "border-line bg-paper-deep/50",
};

const ctaClass =
  "mt-3 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-brand px-5 text-sm font-semibold text-lime transition active:scale-[0.98]";

/**
 * The plain message above the performance numbers: what changed against the listing's own previous 28
 * days, what FoundNearBy did in the same time, and why to keep working. Says what the numbers show and
 * never why they moved.
 */
export function PerformanceStoryBlock({ story }: { story: PerformanceStory }) {
  const { headline, detail, reach, keepGoing, cta, tone } = story;
  return (
    <div className={`mt-3 rounded-2xl border p-4 ${TONE_CLASS[tone]}`}>
      <h3 className="font-display text-base font-semibold text-ink">{headline}</h3>
      <p className="mt-1 text-sm text-ink/80">{detail}</p>
      {reach ? <p className="mt-1 text-xs text-brand-muted">{reach}</p> : null}
      <p className="mt-2 text-sm font-medium text-ink">{keepGoing}</p>
      {cta.external ? (
        <a href={cta.href} target="_blank" rel="noopener noreferrer" className={ctaClass}>
          {cta.label}
          <ExternalLinkIcon className="size-4" aria-hidden />
        </a>
      ) : (
        <Link href={cta.href} className={ctaClass}>
          {cta.label}
          <ArrowRightIcon className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
