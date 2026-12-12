import { BotIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  getLastPilotDailyAt,
  listRecentPilotRuns,
} from "@/server/pilot/access";
import { runPilotNowAction } from "@/server/pilot/actions";
import { PILOT_DAILY_INTERVAL_MS } from "@/server/pilot/policy";

/**
 * Shows when Pilot last ran and recent attention summaries (cron-driven).
 */
export async function PilotCard({ businessId }: { businessId: string }) {
  const [lastAt, runs] = await Promise.all([
    getLastPilotDailyAt(businessId),
    listRecentPilotRuns(businessId, 3),
  ]);

  const nextHint = lastAt
    ? `Next auto check after ${new Date(lastAt.getTime() + PILOT_DAILY_INTERVAL_MS).toLocaleString()}`
    : "Auto-runs when cron hits /api/jobs/run (or tap Run now)";

  return (
    <section className="mt-6 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <BotIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-semibold text-ink">
            Pilot (daily)
          </h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            Checks your Google profile and reviews every ~24h. Never publishes without
            your approval.
          </p>
          <p className="mt-2 text-xs font-medium text-ink">
            {lastAt
              ? `Last run ${lastAt.toLocaleString()}`
              : "Not run yet"}
          </p>
          <p className="mt-0.5 text-xs text-brand-muted">{nextHint}</p>
        </div>
      </div>

      {runs.length > 0 ? (
        <ul className="mt-4 flex flex-col gap-2">
          {runs.map((run) => (
            <li
              key={run.id}
              className="rounded-2xl border border-line px-3 py-2 text-xs text-brand-muted"
            >
              <span className="font-semibold text-ink">
                {run.completedAt?.toLocaleString() ??
                  run.startedAt.toLocaleString()}
              </span>
              <span className="mt-0.5 block">
                {run.summary ?? "Pilot check finished."}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <form action={runPilotNowAction} className="mt-4">
        <SubmitButton
          pendingLabel="Queuing…"
          className={`${primaryButtonClass} w-full`}
        >
          Run Pilot now
        </SubmitButton>
      </form>

      <Link
        href="/actions"
        className="mt-3 flex min-h-11 items-center justify-between gap-2 text-sm font-semibold text-ink active:text-brand-muted"
      >
        Open Actions
        <ChevronRightIcon className="size-4 text-brand-muted" />
      </Link>
    </section>
  );
}

export function PilotCardSkeleton() {
  return (
    <div className="mt-6 h-40 animate-pulse rounded-3xl bg-paper-deep" />
  );
}
