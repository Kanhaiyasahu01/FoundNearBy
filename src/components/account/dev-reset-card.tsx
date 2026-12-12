import { FlaskConicalIcon } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { RESET_CONFIRM_WORD } from "@/server/business/reset-policy";
import { resetBusinessAction } from "@/server/business/reset-actions";

/**
 * Test and demo tool on Account (shown only where `canResetBusiness` allows it; the action checks again).
 * It deletes this business's FoundNearBy data and Google link so the import can be run again from the
 * start. The real Google listing is never changed. A typed word guards against an accidental tap.
 */
export function DevResetCard({ businessName, needsConfirm }: { businessName: string; needsConfirm: boolean }) {
  return (
    <section aria-label="Test tools" className="flex flex-col gap-3 rounded-3xl border border-dashed border-red-300 bg-card p-5 dark:border-red-900">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
          <FlaskConicalIcon className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink">Test tools: start over</h2>
          <p className="mt-0.5 text-sm text-brand-muted">
            Deletes everything FoundNearBy stored for <span className="font-semibold text-ink">{businessName}</span> (profile, reviews,
            score, drafts, settings) and disconnects Google, so you can import again from the beginning.
            <span className="font-semibold text-ink"> Your real Google profile is not changed.</span>
          </p>
          {needsConfirm ? (
            <p role="alert" className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
              Type {RESET_CONFIRM_WORD} to confirm.
            </p>
          ) : null}
        </div>
      </div>
      <form action={resetBusinessAction} className="flex flex-col gap-2 sm:flex-row">
        <input
          name="confirm"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          placeholder={`Type ${RESET_CONFIRM_WORD}`}
          aria-label={`Type ${RESET_CONFIRM_WORD} to confirm`}
          className="h-12 min-h-11 flex-1 rounded-full border border-line bg-paper px-5 text-sm text-ink"
        />
        <SubmitButton
          pendingLabel="Resetting…"
          className="inline-flex h-12 min-h-11 items-center justify-center rounded-full bg-red-600 px-5 text-sm font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
        >
          Disconnect and start over
        </SubmitButton>
      </form>
    </section>
  );
}
