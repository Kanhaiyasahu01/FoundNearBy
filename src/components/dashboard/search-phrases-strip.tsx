import Link from "next/link";
import { loadSearchKeywords } from "@/server/gbp-insights/keywords";

/** How many phrases Home shows (Reports shows the full list). */
const PHRASES_ON_HOME = 3;

/**
 * The top phrases people searched before seeing the listing, read live from Google (never stored). Its
 * own Suspense leaf on Home, so this extra Google call can never delay the numbers. It shows nothing when
 * there is nothing true to say (not verified, not linked, failed): the numbers card above already explains.
 */
export async function SearchPhrasesStrip({ businessId }: { businessId: string }) {
  const result = await loadSearchKeywords(businessId);
  if (result.status === "unavailable" || result.status === "failed") return null;

  if (result.status === "empty") {
    return (
      <p className="mt-3 text-xs text-brand-muted">
        Google has not listed search phrases for {result.rangeLabel} yet. They appear once enough people have searched.
      </p>
    );
  }

  return (
    <div className="mt-3">
      <p className="text-xs font-medium text-brand-muted">What people searched before seeing you · {result.rangeLabel}</p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {result.rows.slice(0, PHRASES_ON_HOME).map((row) => (
          <li key={row.keyword} className="rounded-full bg-paper-deep/70 px-3 py-1 text-xs text-ink">
            {row.keyword} <span className="text-brand-muted">· {row.label}</span>
          </li>
        ))}
      </ul>
      <Link href="/tools/reports" className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-ink underline">
        See all search phrases
      </Link>
    </div>
  );
}
