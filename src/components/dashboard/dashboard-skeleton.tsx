import { InsightCardSkeleton } from "@/components/dashboard/insight-card";

/**
 * Same block order and rough heights as {@link DashboardView}: greeting → hero (with its
 * four score tiles) → Today → numbers → insight rail. Used as the page Suspense fallback so
 * Home does not jump from a short generic skeleton into the real layout (CLS).
 */
export function DashboardSkeleton() {
  return (
    <div className="w-full min-w-0 space-y-4" aria-hidden>
      <header className="space-y-2">
        <div className="h-3 w-28 animate-pulse rounded-full bg-paper-deep" />
        <div className="h-8 w-40 animate-pulse rounded-full bg-paper-deep md:h-10 md:w-56" />
      </header>

      {/* Matches HomeHero: identity row, score ring and the score line. */}
      <div className="rounded-3xl bg-paper-deep p-4 sm:p-5 xl:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-6 w-48 max-w-full animate-pulse rounded-full bg-card/60" />
            <div className="h-4 w-28 animate-pulse rounded-full bg-card/50" />
            <div className="h-9 w-28 animate-pulse rounded-full bg-card/50" />
          </div>
          <div className="size-[84px] shrink-0 animate-pulse rounded-full bg-card/50" />
        </div>
        <div className="mt-6 h-4 w-56 max-w-full animate-pulse rounded-full bg-card/50" />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="min-h-[4.75rem] animate-pulse rounded-2xl bg-card/50" />
          ))}
        </div>
      </div>

      {/* Matches WeekCard and HomeNumbers. */}
      <div data-testid="week-stub" className="min-h-72 animate-pulse rounded-3xl border border-line bg-paper-deep/60" />
      <div data-testid="numbers-stub" className="min-h-48 animate-pulse rounded-3xl border border-line bg-paper-deep/60" />

      <section>
        <div className="h-6 w-24 animate-pulse rounded-full bg-paper-deep" />
        <div className="-mx-4 mt-2 flex gap-3 overflow-hidden px-4 sm:-mx-6 sm:px-6 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <InsightCardSkeleton key={i} />
          ))}
        </div>
      </section>
    </div>
  );
}
