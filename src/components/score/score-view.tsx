import { CheckCircle2Icon, ExternalLinkIcon, ArrowRightIcon, CircleDashedIcon } from "lucide-react";
import Link from "next/link";
import { FixCheckControl } from "@/components/dashboard/fix-check-control";
import type { FixCheckState } from "@/server/optimization/fix-check-model";
import { loadFixCheckStates } from "@/server/optimization/fix-check-store";
import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { needsOnboarding } from "@/server/business/progress";
import { loadOpenDescriptionActionId } from "@/server/improvements/weekly";
import {
  buildScoreBreakdown,
  describeChange,
  googleSearchUrl,
  withDraftLinks,
  withGoogleSearchLinks,
  type HomeTask,
  type ScoreRow,
} from "@/server/optimization/home-model";
import { loadStoredScan } from "@/server/optimization/scan";

const SEVERITY_LABEL: Record<HomeTask["severity"], string> = {
  critical: "Important",
  high: "High impact",
  medium: "Worth doing",
  low: "Small win",
};

function TaskCard({ task, fixState }: { task: HomeTask; fixState?: FixCheckState }) {
  const className =
    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-brand px-5 text-sm font-semibold text-white transition active:scale-[0.97]";
  const content = (
    <>
      {task.label}
      {task.external ? <ExternalLinkIcon className="size-3.5" aria-hidden /> : <ArrowRightIcon className="size-3.5" aria-hidden />}
    </>
  );
  return (
    <li className="rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-paper-deep px-2 py-0.5 text-[11px] font-semibold text-brand-muted">{SEVERITY_LABEL[task.severity]}</span>
        {task.gain > 0 ? <span className="rounded-full bg-lime/50 px-2 py-0.5 text-[11px] font-semibold text-ink">+{task.gain} points</span> : null}
        {task.overdue ? (
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">Overdue</span>
        ) : null}
      </div>
      <p className="mt-1.5 text-base font-semibold text-ink">{task.title}</p>
      <p className="mt-0.5 text-sm text-brand-muted">
        {task.detail} {task.fix}
      </p>
      <div className="mt-3">
        {task.external ? (
          <a href={task.href} target="_blank" rel="noopener noreferrer" className={className}>
            {content}
          </a>
        ) : (
          <Link href={task.href} className={className}>
            {content}
          </Link>
        )}
      </div>
      {/* A fix made on Google gets "I've done this": a re-check later, once Google can show it. */}
      <FixCheckControl task={task} state={fixState} returnTo="/tools/score" />
    </li>
  );
}

function CheckRow({ row, icon }: { row: ScoreRow; icon: "pass" | "pending" }) {
  const Icon = icon === "pass" ? CheckCircle2Icon : CircleDashedIcon;
  return (
    <li className="flex items-start gap-2.5 py-2">
      <Icon className={`mt-0.5 size-4 shrink-0 ${icon === "pass" ? "text-emerald-600 dark:text-emerald-400" : "text-brand-muted"}`} aria-hidden />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{row.title}</span>
        <span className="block text-xs text-brand-muted">{row.detail}</span>
      </span>
    </li>
  );
}

/**
 * The full Local Visibility Score page (`/tools/score`): every fix with its points, what already
 * passes, and what could not be checked yet. Home shows only the top few; this is the whole list.
 * Reads the stored scan only (no Google call).
 */
export async function ScoreView() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");

  const [scan, descriptionActionId] = await Promise.all([
    loadStoredScan(workspace.business.id),
    loadOpenDescriptionActionId(workspace.business.id),
  ]);
  const fixStates = await loadFixCheckStates(workspace.business.id, scan?.scannedAt ?? null);
  const breakdown = buildScoreBreakdown(scan, new Date());
  const model = withGoogleSearchLinks(
    withDraftLinks(breakdown.model, descriptionActionId),
    googleSearchUrl({ name: workspace.business.name, city: workspace.business.location?.city })
  );
  const change = describeChange(model.change);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <PageIntro
        eyebrow="Local Visibility Score"
        title={model.score === null ? "Your score" : `${model.score} out of 100`}
        description={
          model.state === "pending"
            ? "We are checking your Google profile. Your score and your fixes appear here shortly."
            : model.state === "unverified"
              ? "Verify your Google profile first. Your score appears once Google shows it as verified."
              : model.state === "limited"
                ? "Not enough of your Google profile could be read yet to score it honestly."
                : `${change ? `${change}. ` : ""}${model.tasks.length} ${model.tasks.length === 1 ? "fix takes" : "fixes take"} you from ${model.score} to 100 (${model.potentialGain} points).`
        }
      />

      {/* The report an owner sees right after connecting, reopenable here: who fixes what, and what runs weekly. */}
      {model.state === "scored" ? (
        <Link href="/findings" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline">
          See your findings report
        </Link>
      ) : null}

      <section aria-labelledby="score-todo">
        <h2 id="score-todo" className="font-display text-lg font-semibold text-ink">
          To do ({model.tasks.length})
        </h2>
        {model.tasks.length > 0 ? (
          <ul className="mt-2 space-y-2.5">
            {model.tasks.map((task) => (
              <TaskCard key={task.id} task={task} fixState={fixStates[task.id]} />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-brand-muted">
            {model.state === "scored" ? "Nothing to fix right now. We recheck your Google profile every day." : "Your to-do list appears here once your Google profile has been checked."}
          </p>
        )}
      </section>

      {breakdown.passed.length > 0 ? (
        <section aria-labelledby="score-passed" className="rounded-3xl border border-line bg-card p-4">
          <h2 id="score-passed" className="font-display text-base font-semibold text-ink">
            Already good ({breakdown.passed.length})
          </h2>
          <ul className="mt-1 divide-y divide-line">
            {breakdown.passed.map((row) => (
              <CheckRow key={row.id} row={row} icon="pass" />
            ))}
          </ul>
        </section>
      ) : null}

      {breakdown.notChecked.length > 0 ? (
        <section aria-labelledby="score-unchecked" className="rounded-3xl border border-line bg-card p-4">
          <h2 id="score-unchecked" className="font-display text-base font-semibold text-ink">
            Not checked yet ({breakdown.notChecked.length})
          </h2>
          <p className="mt-1 text-xs text-brand-muted">
            We could not read these yet, so they are left out of your score instead of counting for or against you.
            {model.state === "unverified" ? " Most unlock once your Google profile is verified." : ""}
          </p>
          <ul className="mt-1 divide-y divide-line">
            {breakdown.notChecked.map((row) => (
              <CheckRow key={row.id} row={row} icon="pending" />
            ))}
          </ul>
        </section>
      ) : null}

      <p className="text-xs text-brand-muted">
        {breakdown.scannedAt
          ? `Checked ${new Date(breakdown.scannedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · ${breakdown.checked} of ${breakdown.total} checks. `
          : ""}
        The score is our own checklist of how complete, active and automated your Google profile is. It is not a Google ranking, and
        100 is the top: the points in your to-do list add up to exactly what is left to reach it, never past it. It means
        everything we check is up to date today, and it can drop again when things go stale (no post this week, no new review).
      </p>
    </div>
  );
}
