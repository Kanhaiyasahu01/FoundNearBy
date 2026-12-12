import { ArrowRightIcon, CheckCircle2Icon, CircleIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { FixCheckControl } from "@/components/dashboard/fix-check-control";
import type { FixCheckState } from "@/server/optimization/fix-check-model";
import type { HomeScoreModel, HomeTask } from "@/server/optimization/home-model";
import type { WeeklyItem, WeeklyPlan } from "@/server/optimization/weekly-plan";

/** Other fixes shown on Home; the full list is one tap away. */
const OTHER_FIXES_SHOWN = 3;

const buttonClass =
  "inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-ink transition active:scale-[0.97]";

function FixLink({ task }: { task: HomeTask }) {
  const content = (
    <>
      {task.label}
      {task.external ? <ExternalLinkIcon className="size-3.5" aria-hidden /> : <ArrowRightIcon className="size-3.5" aria-hidden />}
    </>
  );
  return task.external ? (
    <a href={task.href} target="_blank" rel="noopener noreferrer" className={buttonClass}>
      {content}
    </a>
  ) : (
    <Link href={task.href} className={buttonClass}>
      {content}
    </Link>
  );
}

function HabitRow({ item }: { item: WeeklyItem }) {
  const Icon = item.done ? CheckCircle2Icon : CircleIcon;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Icon
        className={`size-5 shrink-0 ${item.done ? "text-emerald-600 dark:text-emerald-400" : "text-brand-muted"}`}
        aria-hidden
      />
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-semibold ${item.done ? "text-brand-muted line-through decoration-1" : "text-ink"}`}>
          {item.title}
          <span className="sr-only">{item.done ? " (done this week)" : " (not done yet)"}</span>
        </span>
        <span className="block text-xs text-brand-muted">{item.detail}</span>
      </span>
      {item.done ? null : (
        <span className="flex shrink-0 flex-col items-end gap-1">
          <Link href={item.href} className={buttonClass}>
            {item.label}
            <ArrowRightIcon className="size-3.5" aria-hidden />
          </Link>
          {item.points > 0 ? <span className="text-[11px] font-semibold text-brand-muted">+{item.points} points</span> : null}
        </span>
      )}
    </li>
  );
}

type WeekCardProps = {
  plan: WeeklyPlan;
  weeksInARow: number;
  model: HomeScoreModel;
  /** Failing checks the weekly plan does not already show. */
  otherFixes: readonly HomeTask[];
  /** The "I've done this" state of each fix the owner asked to re-check (absent: nothing asked). */
  fixStates?: Record<string, FixCheckState>;
};

/**
 * "This week" (ADR 0036): four habits that keep a listing active, counted from real data and
 * reset every Monday, then the other fixes from the score's checklist. The habits and the fixes
 * never repeat a job (the weekly checks are left out of "other fixes"), and "See all" opens the
 * whole checklist with the same numbers the hero shows. Server-rendered.
 */
export function WeekCard({ plan, weeksInARow, model, otherFixes, fixStates }: WeekCardProps) {
  const shown = otherFixes.slice(0, OTHER_FIXES_SHOWN);
  const allDone = plan.state === "active" && plan.done === plan.total;

  return (
    <section aria-label="This week" className="min-w-0 max-w-full rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">This week</h2>
          {plan.state === "active" ? (
            <p className="text-xs text-brand-muted">
              {plan.done} of {plan.total} done · resets every Monday
            </p>
          ) : null}
        </div>
        {weeksInARow >= 2 ? (
          <span className="shrink-0 rounded-full bg-lime/50 px-2.5 py-1 text-xs font-semibold text-ink">
            {weeksInARow} weeks in a row
          </span>
        ) : null}
      </div>

      {plan.state === "active" ? (
        <>
          <div
            role="progressbar"
            aria-label="Weekly plan"
            aria-valuemin={0}
            aria-valuemax={plan.total}
            aria-valuenow={plan.done}
            className="mt-3 grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${plan.total}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: plan.total }, (_, i) => (
              <span key={i} className={`h-2 rounded-full ${i < plan.done ? "bg-brand" : "bg-paper-deep"}`} />
            ))}
          </div>
          <ul className="mt-1 divide-y divide-line">
            {plan.items.map((item) => (
              <HabitRow key={item.key} item={item} />
            ))}
          </ul>
          {allDone ? (
            <p className="mt-1 rounded-2xl bg-lime/30 px-3.5 py-2.5 text-sm font-medium text-ink">
              You are done for this week. A new plan starts on Monday.
            </p>
          ) : null}
        </>
      ) : (
        <p className="mt-3 rounded-2xl bg-paper-deep px-3.5 py-3 text-sm text-ink">
          Your weekly plan starts once Google shows your profile as verified. Verify first, then this week&apos;s
          habits appear here. Weeks before that never count against you.
        </p>
      )}

      {shown.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-semibold tracking-wide text-brand-muted uppercase">Other fixes</p>
          <ul className="mt-1 divide-y divide-line">
            {shown.map((task) => (
              <li key={task.id} className="py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm font-medium text-ink">{task.title}</span>
                    {task.gain > 0 ? <span className="text-xs text-brand-muted">+{task.gain} points</span> : null}
                  </span>
                  <FixLink task={task} />
                </div>
                {/* A fix made on Google gets "I've done this": a re-check later, once Google can show it. */}
                <FixCheckControl task={task} state={fixStates?.[task.id]} returnTo="/dashboard" />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* The whole checklist, with the same numbers as the hero (weekly habits included). */}
      {model.tasks.length > 0 ? (
        <Link
          href="/tools/score"
          className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-line px-3.5 text-sm font-semibold text-ink transition active:scale-[0.99] lg:hover:bg-paper-deep"
        >
          <span>
            See all {model.tasks.length} {model.tasks.length === 1 ? "fix" : "fixes"}
            {model.potentialGain > 0 ? ` · ${model.potentialGain} points to reach 100` : ""}
          </span>
          <ArrowRightIcon className="size-4 shrink-0" aria-hidden />
        </Link>
      ) : null}
    </section>
  );
}

/** Same footprint while the stored scan loads, so Home does not jump. */
export function WeekCardSkeleton() {
  return <div aria-hidden className="min-h-72 animate-pulse rounded-3xl border border-line bg-paper-deep/60" />;
}
