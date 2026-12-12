import type { CompetitorView } from "@/server/local-intel-app/view-model";

type CompetitorsCardProps = {
  rows: readonly CompetitorView[];
  /** Whether names are kept. When they are not, rows show a short id instead, and the card says why. */
  namesStored: boolean;
  /** True when the run did not score every point, so the counts cover fewer points. */
  partial: boolean;
};

/**
 * The businesses that beat you most often across the map, ordered by how many points they outrank you at. This is how
 * A leading competitor picks its top competitors (by how often they outrank you, not by distance). Numbers come straight from the scan;
 * nothing is invented. Review and photo growth over 30 days needs a second scan, so it is not shown here yet.
 */
export function CompetitorsCard({ rows, namesStored, partial }: CompetitorsCardProps) {
  if (rows.length === 0) {
    return (
      <section id="competitors" className="mt-4 scroll-mt-20 rounded-3xl border border-line bg-card p-5">
        <h2 className="text-sm font-semibold text-ink">Who is beating you</h2>
        <p className="mt-2 text-sm text-brand-muted">
          No competitors to show for this scan. Either no other business appeared in the results, or the scan has no finished points yet.
        </p>
      </section>
    );
  }
  return (
    <section id="competitors" className="mt-4 scroll-mt-20 rounded-3xl border border-line bg-card p-5">
      <h2 className="text-sm font-semibold text-ink">Who is beating you</h2>
      <p className="mt-0.5 text-xs text-brand-muted">
        Ordered by how many map points each business ranks above you{partial ? " (this scan is partial, so the counts cover fewer points)" : ""}.
      </p>
      <ol className="mt-3 flex flex-col gap-2">
        {rows.map((row, index) => (
          <li key={row.placeId} className="rounded-2xl border border-line px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm font-semibold text-ink">
                {index + 1}. {row.name ?? `Competitor …${row.shortId}`}
              </p>
              <p className="shrink-0 text-right text-xs text-brand-muted">
                <span className="text-base font-semibold tabular-nums text-ink">{row.beatsYouAt}</span> of {row.scoredPoints} points
              </p>
            </div>
            <p className="mt-1 text-xs text-brand-muted">
              Average position {row.averageRank} · best {row.bestRank} · seen at {row.appearances} point{row.appearances === 1 ? "" : "s"}
              {row.rating !== null ? ` · ${row.rating}★` : ""}
              {row.reviewCount !== null ? ` (${row.reviewCount} reviews)` : ""}
              {row.category ? ` · ${row.category}` : ""}
            </p>
            <a
              href={row.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-ink underline"
            >
              See this business on Google Maps
            </a>
          </li>
        ))}
      </ol>
      {!namesStored ? (
        <p className="mt-3 rounded-xl bg-paper-deep px-3 py-2 text-xs text-brand-muted">
          Competitor names are not stored yet. DataForSEO&apos;s terms do not say whether we may keep them, so for real scans we keep only
          the place ID and the numbers until that is decided.
        </p>
      ) : null}
    </section>
  );
}
