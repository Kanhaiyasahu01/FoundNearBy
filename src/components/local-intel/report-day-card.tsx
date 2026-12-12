import { SubmitButton } from "@/components/ui/submit-button";
import { primaryButtonClass } from "@/components/forms/field";
import { saveReportDayAction } from "@/server/local-intel-app/actions";
import { ordinalDay } from "@/server/local-intel-app/setup-model";

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

const longDate = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

type ReportDayCardProps = {
  /** The day the owner chose, or null when they have not. */
  scanDay: number | null;
  /** The day the scan actually runs on (the chosen day, else the one picked for them). */
  effectiveDay: number;
  /** When the next scan is due. */
  nextScan: Date | null;
};

/**
 * Lets the owner pick the day of the month their Maps ranking is checked, as a leading competitor does ("a specific day each month"). Plain
 * words, one select and one button, and it works without script. The scan still waits for the business to open, and it is never
 * made twice in a month.
 */
export function ReportDayCard({ scanDay, effectiveDay, nextScan }: ReportDayCardProps) {
  return (
    <section aria-labelledby="report-day" className="mt-4 rounded-3xl border border-line bg-card p-5">
      <h2 id="report-day" className="text-sm font-semibold text-ink">
        When your Maps ranking is checked
      </h2>
      <p className="mt-0.5 text-xs text-brand-muted">
        Once a month, while your business is open.
        {scanDay === null ? ` We chose the ${ordinalDay(effectiveDay)} for you, so everyone's checks are spread across the month.` : ""}
        {nextScan ? ` The next check is on ${longDate(nextScan)}.` : ""}
      </p>
      <form action={saveReportDayAction} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-ink">
          Day of the month
          <select
            name="day"
            defaultValue={effectiveDay}
            className="min-h-11 rounded-2xl border border-line bg-paper px-3 text-sm font-normal text-ink"
          >
            {DAYS.map((day) => (
              <option key={day} value={day}>
                The {ordinalDay(day)}
              </option>
            ))}
          </select>
        </label>
        <SubmitButton pendingLabel="Saving…" className={primaryButtonClass}>
          Save day
        </SubmitButton>
      </form>
      <p className="mt-2 text-xs text-brand-muted">A check already made this month is not repeated, so a new day applies from the next one.</p>
    </section>
  );
}
