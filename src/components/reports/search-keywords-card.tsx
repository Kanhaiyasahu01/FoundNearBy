import { SearchIcon } from "lucide-react";
import { loadSearchKeywords } from "@/server/gbp-insights/keywords";

/** Same footprint as the loaded card so Suspense does not shift the Reports page. */
export function SearchKeywordsCardSkeleton() {
  return <div className="mt-4 h-72 animate-pulse rounded-3xl bg-paper-deep" aria-hidden="true" />;
}

/**
 * Reports leaf: the phrases people searched to find the business, from Google's own monthly list for the
 * last three complete months. Read live, never stored. Own Suspense boundary so a slow Google call cannot
 * delay the page; soft-fails with plain copy.
 */
export async function SearchKeywordsCard({ businessId }: { businessId: string }) {
  const result = await loadSearchKeywords(businessId);

  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5" aria-labelledby="search-phrases-title">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <SearchIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="search-phrases-title" className="text-sm font-semibold text-ink">
            What people searched to find you
          </h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            {result.status === "ok" || result.status === "empty"
              ? `${result.rangeLabel}. From Google, people who searched and saw your business.`
              : "From Google, people who searched and saw your business."}
          </p>
        </div>
      </div>

      {result.status === "ok" ? (
        <>
          <ol className="mt-4 flex flex-col gap-3">
            {result.rows.map((row) => (
              <li key={row.keyword}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium text-ink">{row.keyword}</span>
                  <span className="shrink-0 tabular-nums text-brand-muted">{row.label}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
                  <div className="h-full rounded-full bg-lime" style={{ width: `${row.barPercent}%` }} />
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-brand-muted">
            Google shows “fewer than N” when only a few people searched a phrase. Use the top phrases as
            ideas for your posts and your profile description.
          </p>
        </>
      ) : result.status === "empty" ? (
        <p className="mt-4 rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
          Google has not shared any search phrases for these months. It only lists a phrase once enough
          people have searched it, so a new or quiet business may show none yet.
        </p>
      ) : (
        <p className="mt-4 rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">{result.message}</p>
      )}
    </section>
  );
}
