import { ClapperboardIcon, GlobeIcon, MessageSquareReplyIcon, PencilLineIcon, RadarIcon, SendIcon, SparklesIcon } from "lucide-react";
import { primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { SwitchButton } from "@/components/ui/switch-button";
import { cn } from "@/lib/utils";
import {
  closeAutomationCardAction,
  enableAllAutomationsAction,
  setAutomationAction,
} from "@/server/improvements/first-run-actions";
import type { AutomationSwitch } from "@/server/improvements/first-run-model";

const ICONS = {
  replies: MessageSquareReplyIcon,
  posts: SendIcon,
  promos: ClapperboardIcon,
  improvements: PencilLineIcon,
  website: GlobeIcon,
  check: RadarIcon,
} as const;

/** The first task after onboarding: every automation with its own switch, and one button for all. */
export function FirstRunCard({ switches }: { switches: readonly AutomationSwitch[] }) {
  const allOn = switches.every((item) => item.on);
  // "Not now" while the owner has switched nothing on. Posters, the website suggestion and daily check start on.
  const chosen = switches.some((item) => item.on && item.key !== "check" && item.key !== "website" && item.key !== "promos");
  return (
    <section aria-label="Your first task: enable automation" className="rounded-3xl border-2 border-lime bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <SparklesIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-brand-muted">Your first task</p>
          <h3 className="font-display text-lg font-semibold text-ink">Enable automation</h3>
        </div>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {switches.map(({ key, title, text, on }) => {
          const Icon = ICONS[key];
          return (
            <li key={key} className="flex items-start gap-3 py-2.5">
              <Icon className="mt-0.5 size-5 shrink-0 text-brand-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{title}</p>
                <p className="text-sm text-brand-muted">{text}</p>
              </div>
              <form action={setAutomationAction}>
                <input type="hidden" name="key" value={key} />
                <input type="hidden" name="on" value={String(!on)} />
                <SwitchButton on={on} label={title} disabled={key === "check"} />
              </form>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {allOn ? null : (
          <form action={enableAllAutomationsAction}>
            <SubmitButton pendingLabel="Turning on…" className={cn(primaryButtonClass, "bg-lime text-brand hover:bg-lime/90")}>
              Enable all
            </SubmitButton>
          </form>
        )}
        <form action={closeAutomationCardAction}>
          <SubmitButton pendingLabel="Closing…" className="min-h-11 rounded-full px-4 text-sm font-semibold text-ink underline">
            {chosen ? "Done" : "Not now"}
          </SubmitButton>
        </form>
      </div>
      <p className="mt-2 text-xs text-brand-muted">You can change each one later on the Automation page.</p>
    </section>
  );
}
