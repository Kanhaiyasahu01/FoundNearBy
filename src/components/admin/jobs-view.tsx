import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { PageIntro } from "@/components/app/page-intro";
import { SubmitButton } from "@/components/ui/submit-button";
import { retryFailedJobAction } from "@/server/admin/job-actions";
import { getJobHealth } from "@/server/admin/job-health";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";

/** "3 min", "2 h": coarse on purpose, this is a glance, not a log. */
function formatAge(seconds: number): string {
  if (seconds < 90) return `${seconds}s`;
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3600)} h`;
}

type StatProps = { label: string; value: string; warn?: boolean };

function Stat({ label, value, warn = false }: StatProps) {
  return (
    <div
      className={`rounded-2xl border p-4 ${
        warn ? "border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40" : "border-line bg-card"
      }`}
    >
      <p className={`text-2xl font-semibold ${warn ? "text-red-700 dark:text-red-300" : "text-ink"}`}>{value}</p>
      <p className="mt-0.5 text-xs font-semibold text-brand-muted">{label}</p>
    </div>
  );
}

/**
 * Operator view of the job queue: backlog, stuck work and dead letters, with a
 * manual retry. ADMIN only, enforced here and again in the retry action.
 */
export async function JobsView() {
  await requireRole([UserRole.ADMIN]);
  const health = await getJobHealth();

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Link
        href="/admin"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-muted active:text-ink"
      >
        <ArrowLeftIcon className="size-4" />
        Admin
      </Link>
      <PageIntro
        eyebrow="Admin"
        title="Background jobs"
        description="Is work flowing, stuck, or failing? Failed jobs stay here until someone retries them."
      />

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="Waiting" value={`${health.queued}`} />
        <Stat label="Running" value={`${health.running}`} />
        <Stat label="Retrying after a failure" value={`${health.retrying}`} warn={health.retrying > 0} />
        <Stat
          label="Stuck (worker likely died)"
          value={`${health.staleRunning}`}
          warn={health.staleRunning > 0}
        />
        <Stat
          label="Oldest due job waiting"
          value={health.oldestDueSeconds === null ? "None" : formatAge(health.oldestDueSeconds)}
          warn={health.oldestDueSeconds !== null && health.oldestDueSeconds > 120}
        />
        <Stat label="Failed (dead letter)" value={`${health.failed}`} warn={health.failed > 0} />
      </div>

      <h2 className="mt-8 font-display text-lg font-semibold text-ink">Failed jobs</h2>
      {health.failedJobs.length === 0 ? (
        <p className="mt-2 text-sm text-brand-muted">Nothing has failed.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {health.failedJobs.map((job) => (
            <li key={job.id} className="rounded-2xl border border-line bg-card p-4">
              <p className="font-mono text-sm font-semibold break-all text-ink">{job.type}</p>
              <p className="mt-1 text-xs text-brand-muted">
                {job.attempts} of {job.maxAttempts} attempts · failed{" "}
                {job.failedAt.toISOString().slice(0, 16).replace("T", " ")} UTC
              </p>
              <p className="mt-2 text-sm break-words text-red-700 dark:text-red-300">
                {job.lastError ?? "No error recorded"}
              </p>
              <form action={retryFailedJobAction} className="mt-3">
                <input type="hidden" name="jobId" value={job.id} />
                <SubmitButton
                  pendingLabel="Retrying…"
                  className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line bg-card px-6 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60 md:w-auto"
                >
                  Retry this job
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
