import { CheckIcon, ClockIcon } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { canMarkDone, clockLabel, type FixCheckState } from "@/server/optimization/fix-check-model";
import type { HomeTask } from "@/server/optimization/home-model";
import { markFixDoneAction } from "@/server/optimization/fix-check-actions";

type FixCheckControlProps = {
  task: Pick<HomeTask, "id" | "external" | "fixKind">;
  /** What the server worked out for this fix; absent means nothing was asked yet. */
  state?: FixCheckState;
  /** The page the owner is on, so the action sends them back to it. */
  returnTo: "/dashboard" | "/tools/score" | "/findings";
};

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-paper px-4 text-sm font-semibold text-ink transition active:scale-95 disabled:opacity-60";

function DoneForm({ ruleId, returnTo, label }: { ruleId: string; returnTo: FixCheckControlProps["returnTo"]; label: string }) {
  return (
    <form action={markFixDoneAction}>
      <input type="hidden" name="ruleId" value={ruleId} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <SubmitButton pendingLabel="Saving…" className={buttonClass}>
        <CheckIcon className="size-4" aria-hidden />
        {label}
      </SubmitButton>
    </form>
  );
}

/**
 * "I've done this" under a fix the owner makes on Google. Google takes about 10 minutes to show a change, so the
 * tap schedules a re-check for then, and the fix says so. It goes away by itself once Google shows the change; if
 * Google still shows the problem after the re-check, it says that plainly and offers the tap again. Renders nothing
 * for a fix that is not made on Google (in-app fixes are approved and read back already).
 */
export function FixCheckControl({ task, state, returnTo }: FixCheckControlProps) {
  if (!canMarkDone(task)) return null;

  if (state?.kind === "checking") {
    return (
      <p role="status" className="mt-1 flex items-start gap-1.5 text-xs text-brand-muted">
        <ClockIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          {state.due ? "Checking now." : `Thanks. We will check around ${clockLabel(state.checkAt)}.`} Google can take about 10 minutes
          to show a change. This disappears once Google shows it.
        </span>
      </p>
    );
  }

  if (state?.kind === "still_failing") {
    return (
      <div className="mt-1">
        <p role="status" className="text-xs text-brand-muted">
          Google still shows this (checked at {clockLabel(state.checkedAt)}). If you changed it just now, give it a few more minutes.
        </p>
        <DoneForm ruleId={task.id} returnTo={returnTo} label="I've changed it, check again" />
      </div>
    );
  }

  return (
    <div className="mt-1">
      <DoneForm ruleId={task.id} returnTo={returnTo} label="I've done this" />
      <p className="mt-1 text-xs text-brand-muted">Google can take about 10 minutes to show a change, so we check a little later.</p>
    </div>
  );
}
