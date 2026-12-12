import Link from "next/link";
import { cn } from "@/lib/utils";
import type { Standing } from "@/server/local-intel-app/competitor-analysis";
import { loadHomeComparison } from "@/server/local-intel-app/home-comparison";

/** One side: who, stars and how many reviews. */
function Side({ standing, you }: { standing: Standing; you: boolean }) {
  return (
    <div className={cn("min-w-0 rounded-2xl px-3 py-3", you ? "bg-lime/60" : "bg-paper-deep")}>
      <p className="truncate text-xs font-semibold text-brand-muted">{standing.name}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{standing.rating !== null ? `${standing.rating.toFixed(1)}★` : "–"}</p>
      <p className="text-xs tabular-nums text-ink">{standing.reviewCount ?? "?"} reviews</p>
    </div>
  );
}

/** The first thing on Home: who ranks above you, by the numbers, and the one thing to do about it. */
export async function CompetitorStrip({ businessId, category }: { businessId: string; category: string }) {
  const comparison = await loadHomeComparison(businessId, category);
  const rival = comparison?.rivals[0];
  const step = comparison?.steps[0];
  if (!comparison || !rival || !step) return null;
  return (
    <section aria-labelledby="home-comparison" className="rounded-3xl border border-line bg-card p-4 sm:p-5">
      <h2 id="home-comparison" className="font-display text-lg font-semibold text-ink">
        {rival.name} shows up above you
      </h2>
      <p className="text-xs text-brand-muted">On Google Maps for “{comparison.keyword}”.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Side standing={comparison.you} you />
        <Side standing={rival} you={false} />
      </div>
      <p className="mt-3 text-xs text-brand-muted">{step.why}</p>
      <Link href={step.href} className="mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
        {step.title}
      </Link>
      <Link href="/tools/maps#analysis" className="mt-1 flex min-h-11 items-center justify-center text-sm font-semibold text-ink underline">
        See the full comparison
      </Link>
    </section>
  );
}
