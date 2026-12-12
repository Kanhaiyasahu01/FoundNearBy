import { AutoRefresh } from "@/components/ui/auto-refresh";

/**
 * Home, right after connecting Google: the first check is on its way. A moving bar says the work is
 * running (it never shows a fake percentage), and the page refreshes itself every few seconds so the
 * score and the to-do list replace this the moment the check is stored. Rendered only while a check is
 * queued or running, so it can never spin without work behind it.
 */
export function RunningFindingsBanner() {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Running your findings"
      className="rounded-3xl border border-line bg-card p-4 sm:p-5"
    >
      {/* About two minutes of polling; a slower check simply appears on the next visit. */}
      <AutoRefresh active intervalMs={3000} maxTicks={40} />
      <h2 className="font-display text-lg font-semibold text-ink">Running your findings…</h2>
      <p className="mt-1 text-sm text-brand-muted">
        Reading your Google profile and running 25 checks. This takes about a minute. Nothing is changed on Google.
      </p>
      <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-paper-deep" aria-hidden>
        <div className="findings-bar absolute inset-y-0 left-0 w-1/3 rounded-full bg-brand" />
      </div>
      <p className="mt-2 text-xs text-brand-muted">Profile · Categories · Photos · Reviews · Posts · Customer actions</p>
    </section>
  );
}
