import { CalendarCheckIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { FirstRunCard } from "@/components/dashboard/first-run-card";
import { FixCheckControl } from "@/components/dashboard/fix-check-control";
import type { FixCheckState } from "@/server/optimization/fix-check-model";
import { SinceCard } from "@/components/findings/since-card";
import { primaryButtonClass } from "@/components/forms/field";
import type { HomeTask } from "@/server/optimization/home-model";
import type { Findings } from "@/server/optimization/findings";
import type { FindingGroup } from "@/server/optimization/findings-model";

const linkClass =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-line bg-paper px-4 text-sm font-semibold text-ink transition active:scale-95";

/** The button on one finding: in the app or out to Google. */
function FixLink({ task }: { task: HomeTask }) {
  if (task.external) {
    return (
      <a href={task.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {task.label}
        <ExternalLinkIcon className="size-4" aria-hidden />
      </a>
    );
  }
  return (
    <Link href={task.href} className={linkClass}>
      {task.label}
    </Link>
  );
}

function Group({ group, fixStates }: { group: FindingGroup; fixStates: Record<string, FixCheckState> }) {
  return (
    <section aria-label={group.title} className="rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 font-display text-lg font-semibold text-ink">{group.title}</h2>
        {group.gain > 0 ? (
          <span className="shrink-0 rounded-full bg-lime/50 px-2.5 py-1 text-xs font-semibold text-accent-ink">+{group.gain} points</span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-brand-muted">{group.hint}</p>
      <ul className="mt-3 divide-y divide-line">
        {group.tasks.map((task) => (
          <li key={task.id} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{task.title}</p>
                <p className="mt-0.5 text-sm text-brand-muted">{task.detail}</p>
              </div>
              {group.key === "prepare" ? null : <FixLink task={task} />}
            </div>
            {/* A fix made on Google gets "I've done this": a re-check later, once Google can show it. */}
            {group.key === "google" ? <FixCheckControl task={task} state={fixStates[task.id]} returnTo="/findings" /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What keeps happening after this page, said only as far as it really runs. */
function EveryWeek({ weeklyRuns }: { weeklyRuns: boolean }) {
  const rows: { when: string; what: string }[] = [
    { when: "Every day", what: "FoundNearBy re-checks your Google profile, syncs new reviews and drafts replies for you to approve." },
    {
      when: "Every week",
      what: weeklyRuns
        ? "It prepares posts and profile improvements for your OK."
        : "Posts and profile improvements are prepared for your OK once you turn weekly work on.",
    },
    { when: "Every Monday", what: "Your four-habit plan resets: reply to reviews, ask for a review, add a photo, post an update." },
    { when: "Always", what: "Nothing goes to Google until you approve it, except replies to 4 and 5 star reviews if you switch that on." },
  ];
  return (
    <section aria-label="How FoundNearBy keeps improving it" className="rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <CalendarCheckIcon className="size-5 text-accent-ink" aria-hidden />
        <h2 className="font-display text-lg font-semibold text-ink">How it keeps improving</h2>
      </div>
      <dl className="mt-3 space-y-2.5">
        {rows.map((row) => (
          <div key={row.when} className="grid grid-cols-[6.5rem_1fr] gap-3 text-sm">
            <dt className="font-semibold text-ink">{row.when}</dt>
            <dd className="text-brand-muted">{row.what}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The report itself: score, what we found, who fixes what, what runs weekly, then Home. */
export function FindingsReport({ findings }: { findings: Findings & { state: "ready" } }) {
  const { score, issueCount, potentialGain, groups, facts, progress, showFirstRun, weeklyRuns } = findings;
  return (
    <div className="space-y-4">
      <section aria-label="Your Google profile score" className="rounded-3xl border border-line bg-brand p-5 text-lime">
        <p className="text-xs font-semibold opacity-80">Local Visibility Score</p>
        <p className="mt-1 font-display text-5xl font-semibold tracking-tight">
          {score}
          <span className="text-2xl font-medium opacity-80"> / 100</span>
        </p>
        <p className="mt-2 text-sm opacity-90">
          {issueCount === 0
            ? "Everything we check is in good shape. FoundNearBy keeps watching it."
            : `${issueCount} ${issueCount === 1 ? "fix" : "fixes"} could add up to ${potentialGain} ${potentialGain === 1 ? "point" : "points"}.`}
        </p>
      </section>

      {facts.length > 0 ? (
        <section aria-label="What we found on Google" className="rounded-3xl border border-line bg-card p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold text-ink">What we found on Google</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {progress?.hasProgress ? <SinceCard progress={progress} /> : null}

      {groups.map((group) => (
        <Group key={group.key} group={group} fixStates={findings.fixStates} />
      ))}

      <EveryWeek weeklyRuns={weeklyRuns} />

      {showFirstRun ? <FirstRunCard started={false} /> : null}

      <Link href="/dashboard" className={primaryButtonClass}>
        Go to Home
      </Link>
    </div>
  );
}
