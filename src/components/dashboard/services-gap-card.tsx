import { ListChecksIcon } from "lucide-react";
import Link from "next/link";
import { SubmitButton } from "@/components/ui/submit-button";
import { prepareServicesNowAction } from "@/server/actions/service-proposal-actions";
import type { ServicesGap } from "@/server/optimization/startup-insights-model";

/** How many of Google's services are named on Home (the rest are on the Business page). */
const NAMED = 8;

/**
 * The services Google lists for the business's category that the listing does not show. Worded as a prompt,
 * not a score: only the owner knows what the business really offers (a health service claimed but not
 * provided is a false claim), and a free-form service called "Home delivery" is not matched to Google's
 * "Delivery". Nothing is sent to Google from here. "Prepare for my approval" builds the proposal now (the same one
 * the weekly run prepares; the AI only points at services the owner's own words state, and only those start
 * ticked) and opens it, where the owner ticks what is true and approves. While the profile is not verified Google
 * features are paused, so the button is replaced by a note. Renders nothing when there is nothing missing.
 */
export function ServicesGapCard({ gap, locked = false }: { gap: ServicesGap | null; locked?: boolean }) {
  if (!gap || gap.missing.length === 0) return null;
  const shown = gap.missing.slice(0, NAMED);
  const more = gap.missing.length - shown.length;

  return (
    <section aria-label="Services Google lists for your category" className="min-w-0 max-w-full rounded-3xl border border-line bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-ink">Services Google lists for your category</h2>
          <p className="text-xs text-brand-muted">
            Google lists {gap.offered} for your category. Your Google profile shows {gap.listed}.
          </p>
        </div>
        <ListChecksIcon className="size-5 shrink-0 text-brand-muted" aria-hidden />
      </div>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {shown.map((name) => (
          <li key={name} className="rounded-full bg-paper-deep/70 px-3 py-1 text-xs text-ink">
            {name}
          </li>
        ))}
        {more > 0 ? <li className="px-1 py-1 text-xs text-brand-muted">and {more} more</li> : null}
      </ul>
      <p className="mt-3 text-sm text-brand-muted">
        Add only the ones you really offer, and skip any you already list under another name. You choose which to add and
        approve it before anything is sent.
      </p>
      {locked ? (
        <p className="mt-2 text-sm font-medium text-ink">Preparing services unlocks once your Google profile is verified.</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
          <form action={prepareServicesNowAction}>
            <SubmitButton
              pendingLabel="Preparing…"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold text-lime transition active:scale-[0.98] disabled:opacity-60 sm:w-auto"
            >
              Prepare for my approval
            </SubmitButton>
          </form>
          <Link href="/tools/business" className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-ink underline">
            Choose them myself
          </Link>
        </div>
      )}
    </section>
  );
}
