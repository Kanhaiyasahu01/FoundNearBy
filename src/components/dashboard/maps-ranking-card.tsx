import { ChevronRightIcon, RadarIcon } from "lucide-react";
import Link from "next/link";
import { MiniRankGrid } from "@/components/local-intel/mini-rank-grid";
import { loadMapsSummary } from "@/server/local-intel-app/summary";

const percent = (share: number | null) => (share === null ? "–" : `${Math.round(share * 100)}%`);

/** Same footprint as the loaded card so the page does not jump while it streams in. */
export function MapsRankingCardSkeleton() {
  return <div className="h-44 animate-pulse rounded-3xl bg-paper-deep" />;
}

/** The card's frame: icon, title, the Premium mark, a "Sample data" note when it applies, and the whole card as the link. */
function Frame({ sample, children }: { sample: boolean; children: React.ReactNode }) {
  return (
    <Link
      href="/tools/maps"
      className="block rounded-3xl border border-line bg-card p-4 transition active:scale-[0.99] active:bg-lime/20 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lime/50 text-accent-ink">
          <RadarIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">Where you rank on Google Maps</h3>
            <span className="rounded-full bg-lime px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-ink">Premium</span>
            {sample ? (
              <span className="rounded-full border border-amber-300 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:border-amber-700 dark:text-amber-200">
                Sample data
              </span>
            ) : null}
          </div>
        </div>
        <ChevronRightIcon className="mt-1 size-4 shrink-0 text-brand-muted" aria-hidden />
      </div>
      <div className="mt-3">{children}</div>
    </Link>
  );
}

/**
 * Home's always-visible view of the Maps ranking feature. It shows the latest scan as a small heat map with the headline
 * numbers, or the one next step: set it up, run the first scan, or wait for a scan in progress. Absent until a data
 * provider is configured. Every state is a link to the full screen.
 */
export async function MapsRankingCard({ businessId }: { businessId: string }) {
  const summary = await loadMapsSummary(businessId);
  if (summary.state === "off") return null;

  if (summary.state === "not_set_up") {
    return (
      <Frame sample={summary.sample}>
        {summary.mode === "manual" ? (
          <>
            <p className="text-sm text-ink">See where customers can find you on the map, and who beats you.</p>
            <p className="mt-1 text-xs text-brand-muted">Set up from your Google profile in one tap.</p>
          </>
        ) : summary.mode === "agent" ? (
          <>
            <p className="text-sm text-ink">Your AI agent is setting up your map ranking.</p>
            <p className="mt-1 text-xs text-brand-muted">It reads your Google profile and checks in every day. Nothing for you to do.</p>
          </>
        ) : (
          <p className="text-sm text-ink">Map ranking is not switched on for your account yet.</p>
        )}
      </Frame>
    );
  }
  if (summary.state === "no_scan") {
    return (
      <Frame sample={summary.sample}>
        {summary.mode === "manual" ? (
          <>
            <p className="text-sm text-ink">Ready to scan &ldquo;{summary.keyword}&rdquo;.</p>
            <p className="mt-1 text-xs text-brand-muted">Tap to run your first scan and see your map.</p>
          </>
        ) : (
          <>
            <p className="text-sm text-ink">Your AI agent will run your first map scan for &ldquo;{summary.keyword}&rdquo;.</p>
            <p className="mt-1 text-xs text-brand-muted">It scans automatically every month. Nothing for you to do.</p>
          </>
        )}
      </Frame>
    );
  }
  if (summary.state === "running") {
    return (
      <Frame sample={summary.sample}>
        <p role="status" className="text-sm text-ink">
          Scanning &ldquo;{summary.keyword}&rdquo;… {summary.scored} of {summary.total} points done.
        </p>
        <p className="mt-1 text-xs text-brand-muted">Tap to watch it fill in.</p>
      </Frame>
    );
  }

  const when = summary.finishedAt?.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return (
    <Frame sample={summary.sample}>
      <div className="flex items-center gap-4">
        <MiniRankGrid cells={summary.cells} className="w-24 shrink-0 sm:w-28" />
        <div className="min-w-0 flex-1">
          {summary.failed ? (
            <p className="text-sm text-ink">The last scan did not finish. Tap to try again.</p>
          ) : (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              <div>
                <dt className="text-xs text-brand-muted">Average position</dt>
                <dd className="text-lg font-semibold tabular-nums text-ink">{summary.averageRank ?? "–"}</dd>
              </div>
              <div>
                <dt className="text-xs text-brand-muted">In the top 3</dt>
                <dd className="text-lg font-semibold tabular-nums text-ink">{percent(summary.topShare)}</dd>
              </div>
            </dl>
          )}
          <p className="mt-1.5 truncate text-xs text-brand-muted">
            &ldquo;{summary.keyword}&rdquo;{when ? ` · ${when}` : ""}
            {summary.scored < summary.total ? ` · ${summary.scored} of ${summary.total} points` : ""}
          </p>
        </div>
      </div>
    </Frame>
  );
}
