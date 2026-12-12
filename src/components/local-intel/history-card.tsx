import { formatMicroUsd, type RunRecord } from "@/server/local-intel";

const STATUS_WORDS: Record<string, string> = {
  QUEUED: "Waiting to start",
  SUBMITTING: "Sending",
  COLLECTING: "In progress",
  SUCCEEDED: "Finished",
  PARTIAL: "Partly finished",
  FAILED: "Did not finish",
  CANCELLED: "Cancelled",
};

/** What a scan cost: the final charge once it is settled, otherwise the amount set aside. Sample scans cost nothing. */
function costText(run: RunRecord): string {
  if (run.dataSource === "sandbox") return "Free";
  return run.settledAt !== null ? formatMicroUsd(run.chargedMicroUsd) : `${formatMicroUsd(Math.max(run.estimateMicroUsd, run.chargedMicroUsd))} reserved`;
}

/** The last few scans with their status and cost, so the owner always sees what was run and what it cost. */
export function HistoryCard({ runs }: { runs: readonly RunRecord[] }) {
  if (runs.length === 0) return null;
  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <h2 className="text-sm font-semibold text-ink">Recent scans</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {runs.map((run) => (
          <li key={run.id} className="flex items-start justify-between gap-3 rounded-2xl border border-line px-4 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{run.keyword}</p>
              <p className="text-xs text-brand-muted">
                {run.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · {run.gridSize} × {run.gridSize}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-sm font-semibold text-ink">{STATUS_WORDS[run.status] ?? run.status}</p>
              <p className="text-xs text-brand-muted">{costText(run)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
