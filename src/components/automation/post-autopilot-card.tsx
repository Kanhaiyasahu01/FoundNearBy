import { CalendarClockIcon } from "lucide-react";
import Link from "next/link";
import { SubmitButton } from "@/components/ui/submit-button";
import { inputClass, primaryButtonClass } from "@/components/forms/field";
import { isLlmConfigured } from "@/server/llm/config";
import {
  AUTOPILOT_AHEAD_MAX,
  AUTOPILOT_CADENCES,
  AUTOPILOT_CADENCE_LABEL,
  AUTOPILOT_TIME_ZONES,
} from "@/server/posts/autopilot-model";
import { savePostAutopilotAction } from "@/server/posts/autopilot-actions";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";

/** Same footprint so Suspense does not shift the Automation page. */
export function PostAutopilotCardSkeleton() {
  return <div className="mt-4 h-96 animate-pulse rounded-3xl bg-paper-deep" />;
}

/** "10:00 AM" style label for an hour 0-23. */
function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "AM" : "PM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${suffix}`;
}

/**
 * Auto-posting settings (a leading competitor-style): how often, at what time and how many
 * posts to keep scheduled ahead. The AI writes them and they land in the
 * calendar. Posts are public, so every one waits for the owner's approval
 * (ADR 0027); there is no auto-send switch.
 */
export async function PostAutopilotCard({
  businessId,
}: {
  businessId: string;
}) {
  const { config, lastRunAt } = await loadPostAutopilot(businessId);
  const aiOn = isLlmConfigured();

  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <CalendarClockIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Auto posts</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            AI writes and schedules Google posts for you. Each one waits for
            your approval in the calendar, and you can approve a whole batch
            with one tap.
          </p>
        </div>
      </div>

      {!aiOn ? (
        <p className="mt-4 rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
          AI writing isn&apos;t switched on for this app yet, so auto posts
          can&apos;t run.
        </p>
      ) : (
        <form action={savePostAutopilotAction} className="mt-4 flex flex-col gap-3">
          <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line px-4 py-3 active:bg-lime/20">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={config.enabled}
              className="size-5 shrink-0 rounded border-line accent-ink"
            />
            <span className="text-sm font-semibold text-ink">Write posts for me automatically</span>
          </label>
          <p className="-mt-1 px-1 text-xs text-brand-muted">
            &ldquo;Posts ready in advance&rdquo; is how many future posts FoundNearBy keeps written and waiting for your
            approval at one time. Every week with 2 in advance means the next two weeks are always ready. Nothing goes to
            Google until you approve it.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-brand-muted">How often</span>
              <select name="cadence" defaultValue={config.cadence} className={inputClass}>
                {AUTOPILOT_CADENCES.map((value) => (
                  <option key={value} value={value}>
                    {AUTOPILOT_CADENCE_LABEL[value]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-brand-muted">At</span>
              <select name="hour" defaultValue={config.hour} className={inputClass}>
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>
                    {hourLabel(hour)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-brand-muted">Posts ready in advance</span>
              <select name="ahead" defaultValue={config.ahead} className={inputClass}>
                {Array.from({ length: AUTOPILOT_AHEAD_MAX }, (_, i) => i + 1).map(
                  (count) => (
                    <option key={count} value={count}>
                      {count} {count === 1 ? "post" : "posts"} in advance
                    </option>
                  )
                )}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-brand-muted">Time zone</span>
              <select name="timeZone" defaultValue={config.timeZone} className={inputClass}>
                {AUTOPILOT_TIME_ZONES.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone.replace("_", " ")}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-brand-muted">
              Topic (optional)
            </span>
            <input
              name="brief"
              defaultValue={config.brief ?? ""}
              maxLength={300}
              placeholder="e.g. monsoon hair care"
              className={inputClass}
            />
          </label>

          <SubmitButton
            pendingLabel="Saving…"
            className={`${primaryButtonClass} w-full`}
          >
            Save auto posts
          </SubmitButton>
        </form>
      )}

      <p className="mt-3 text-xs text-brand-muted">
        {config.enabled && lastRunAt
          ? `Last wrote posts ${lastRunAt.toLocaleDateString()}. `
          : ""}
        <Link href="/tools/calendar" className="font-semibold text-ink underline">
          Open calendar
        </Link>
      </p>
    </section>
  );
}
