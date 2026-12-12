import { SparklesIcon } from "lucide-react";
import Link from "next/link";
import { SubmitButton } from "@/components/ui/submit-button";
import { inputClass, primaryButtonClass } from "@/components/forms/field";
import { googleAccess } from "@/server/channels/gbp/google-access";
import { IMPROVEMENT_CADENCES, IMPROVEMENT_CADENCE_LABEL } from "@/server/improvements/settings-model";
import { saveProfileImprovementsAction } from "@/server/improvements/settings-actions";
import { loadLastImprovementRun, loadProfileImprovements } from "@/server/improvements/settings-store";
import { describeGoogleSuggestions } from "@/server/improvements/suggestions-model";
import { isLlmConfigured } from "@/server/llm/config";
import { GOOGLE_LISTINGS_URL } from "@/server/optimization/home-model";
import { loadStoredScan } from "@/server/optimization/scan";

/** Same footprint so Suspense does not shift the Automation page. */
export function ProfileImprovementsCardSkeleton() {
  return <div className="mt-4 h-80 animate-pulse rounded-3xl bg-paper-deep" />;
}

function checkboxRow(name: string, label: string, hint: string, checked: boolean) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border border-line px-4 py-3 active:bg-lime/20">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-0.5 size-5 shrink-0 rounded border-line accent-ink" />
      <span>
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="mt-0.5 block text-xs text-brand-muted">{hint}</span>
      </span>
    </label>
  );
}

/**
 * Profile improvements: FoundNearBy checks the Google profile on a schedule and prepares fixes (a
 * better description, attributes) for the owner's approval. Its own switch: it does not depend on
 * Auto posts. Nothing is sent to Google until the owner approves it (ADR 0027).
 */
export async function ProfileImprovementsCard({ businessId }: { businessId: string }) {
  const [config, lastRun, access, scan] = await Promise.all([
    loadProfileImprovements(businessId),
    loadLastImprovementRun(businessId),
    googleAccess(businessId),
    loadStoredScan(businessId),
  ]);
  const aiOn = isLlmConfigured();
  // From the last scan (no Google call here): what Google changed that the owner has not reviewed.
  const suggestions = scan && access.allowed ? describeGoogleSuggestions(scan.stats.googleSuggestions) : [];

  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <SparklesIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Profile improvements</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            FoundNearBy looks at your Google profile and prepares fixes, like a clearer description. Each one waits for your approval before it
            reaches Google.
          </p>
        </div>
      </div>

      {!access.allowed ? (
        <p className="mt-4 rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
          Paused until your Google profile is verified. Nothing is prepared before then.
        </p>
      ) : null}

      {suggestions.length > 0 ? (
        <div className="mt-4 rounded-2xl border border-line bg-paper-deep px-4 py-3">
          <p className="text-sm font-semibold text-ink">Google suggests changes to your Google profile</p>
          <ul className="mt-1.5 space-y-1.5">
            {suggestions.map((row) => (
              <li key={row.label} className="text-sm text-ink">
                {row.label}
                {row.items.length > 0 ? (
                  <span className="mt-0.5 block text-xs text-brand-muted">
                    {row.items.slice(0, 8).join(", ")}
                    {row.items.length > 8 ? ` and ${row.items.length - 8} more` : ""}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-brand-muted">
            These are shown on Google until you accept or reject them.{" "}
            <a href={GOOGLE_LISTINGS_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline">
              Review on Google
            </a>
          </p>
        </div>
      ) : null}

      {!aiOn ? (
        <p className="mt-4 rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">
          AI writing isn&apos;t switched on for this app yet, so improvements can&apos;t be prepared.
        </p>
      ) : (
        <form action={saveProfileImprovementsAction} className="mt-4 flex flex-col gap-3">
          {checkboxRow("enabled", "Prepare improvements automatically", "Runs with the daily check.", config.enabled)}

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-brand-muted">How often</span>
            <select name="cadence" defaultValue={config.cadence} className={inputClass}>
              {IMPROVEMENT_CADENCES.map((value) => (
                <option key={value} value={value}>
                  {IMPROVEMENT_CADENCE_LABEL[value]}
                </option>
              ))}
            </select>
          </label>

          {checkboxRow("description", "Rewrite a weak description", "Keeps what is true; never adds links, phone numbers or offers.", config.description)}
          {checkboxRow("attributes", "Suggest attributes", "Only ones your own words support, like “wheelchair accessible”.", config.attributes)}
          {checkboxRow(
            "services",
            "Offer the services Google lists",
            "For your category. You tick only the ones you really offer; nothing is ticked for you unless your own words say it.",
            config.services
          )}

          <SubmitButton pendingLabel="Saving…" className={`${primaryButtonClass} w-full`}>
            Save profile improvements
          </SubmitButton>
        </form>
      )}

      <p className="mt-3 text-xs text-brand-muted">
        {lastRun ? `Last prepared ${lastRun.at.toLocaleDateString()}${lastRun.summary ? `: ${lastRun.summary}` : ""}. ` : ""}
        <Link href="/tools/ready" className="font-semibold text-ink underline">
          See what is waiting
        </Link>
      </p>
    </section>
  );
}
