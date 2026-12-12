import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { CompetitorAnalysis, Standing } from "@/server/local-intel-app/competitor-analysis";
import { cn } from "@/lib/utils";

/** One business: name, stars and a bar showing its reviews against the largest in the comparison. */
function Row({ standing, most, you }: { standing: Standing; most: number; you: boolean }) {
  const width = standing.reviewCount === null ? 0 : Math.max(4, Math.round((standing.reviewCount / most) * 100));
  return (
    <li className={cn("rounded-2xl px-3.5 py-3", you ? "bg-lime/60" : "bg-paper-deep")}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-semibold text-ink">{standing.name}</span>
        <span className="shrink-0 tabular-nums text-ink">
          {standing.rating !== null ? `${standing.rating.toFixed(1)}★` : "no rating"}
          <span className="text-brand-muted"> · {standing.reviewCount ?? "?"} reviews</span>
        </span>
      </div>
      <div className="mt-2 h-2 rounded-full bg-card" aria-hidden>
        <div className={cn("h-2 rounded-full", you ? "bg-primary" : "bg-brand-muted/60")} style={{ width: `${width}%` }} />
      </div>
    </li>
  );
}

/** You against the businesses above you, and what to do about it. */
export function CompetitorAnalysisCard({ analysis }: { analysis: CompetitorAnalysis }) {
  const everyone = [analysis.you, ...analysis.rivals];
  const most = Math.max(1, ...everyone.map((s) => s.reviewCount ?? 0));
  return (
    <section id="analysis" className="mt-4 scroll-mt-20 rounded-3xl border border-line bg-card p-5">
      <h2 className="text-sm font-semibold text-ink">You and the businesses above you</h2>
      <p className="mt-0.5 text-xs text-brand-muted">Your numbers come from your synced reviews, theirs from the latest scan.</p>
      <ul className="mt-3 flex flex-col gap-2">
        {everyone.map((standing, index) => (
          <Row key={`${standing.name}-${index}`} standing={standing} most={most} you={index === 0} />
        ))}
      </ul>

      <h3 className="mt-5 text-sm font-semibold text-ink">What to do next</h3>
      <ol className="mt-2 flex flex-col gap-2">
        {analysis.steps.map((step) => (
          <li key={step.id}>
            <Link href={step.href} className="flex min-h-14 items-center gap-3 rounded-2xl border border-line px-4 py-3 transition active:bg-paper-deep">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{step.title}</span>
                <span className="block text-xs text-brand-muted">{step.why}</span>
              </span>
              <ChevronRightIcon className="size-4 shrink-0 text-brand-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
