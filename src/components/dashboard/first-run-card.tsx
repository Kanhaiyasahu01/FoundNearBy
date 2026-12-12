import { SparklesIcon } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { primaryButtonClass } from "@/components/forms/field";
import { skipWeeklyWorkAction, startWeeklyWorkAction } from "@/server/improvements/first-run-actions";

/**
 * Shown once, on Home, until the owner chooses: should FoundNearBy do the weekly Google work? One tap
 * turns on Auto posts and Profile improvements; the other turns both off. Either way the card goes
 * away for good. The wording says plainly what runs and that nothing reaches Google without the
 * owner's approval.
 */
export function FirstRunCard({ started }: { started: boolean }) {
  if (started) {
    return (
      <section aria-label="FoundNearBy is getting started" className="rounded-3xl border border-line bg-lime/30 p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold text-ink">FoundNearBy is getting started</h2>
        <p className="mt-1 text-sm text-brand-muted">
          Your first posts and improvements appear under &ldquo;Ready for your OK&rdquo; in about a minute. You can change this any time on the
          Automation page.
        </p>
      </section>
    );
  }
  return (
    <section aria-label="Let FoundNearBy do your weekly Google work" className="rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <SparklesIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-ink">Let FoundNearBy do your weekly Google work?</h2>
          <p className="mt-1 text-sm text-brand-muted">
            Every week it writes a Google post for you and suggests a clearer description and the attributes that fit your business. You see
            each one first. <span className="font-semibold text-ink">Nothing goes to Google until you approve it.</span> You can turn any of it off
            on the Automation page.
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <form action={startWeeklyWorkAction}>
          <SubmitButton pendingLabel="Turning on…" className={primaryButtonClass}>
            Turn on
          </SubmitButton>
        </form>
        <form action={skipWeeklyWorkAction}>
          <SubmitButton pendingLabel="Saving…" className="min-h-11 rounded-full px-4 text-sm font-semibold text-ink underline">
            Not now
          </SubmitButton>
        </form>
      </div>
    </section>
  );
}
