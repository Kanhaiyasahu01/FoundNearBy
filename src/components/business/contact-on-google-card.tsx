import { HoursEditorWithAi } from "@/components/business/hours-editor-with-ai";
import { isLlmConfigured } from "@/server/llm/config";
import { inputClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { proposeProfileFieldAction } from "@/server/actions/profile-field-actions";
import type { InAppField } from "@/server/actions/profile-field-build";
import { canEditHoursInApp, formatRegularHours } from "@/server/business/hours";
import type { GbpRegularHours } from "@/server/channels/gbp/types";

type Props = {
  phone: string | null;
  website: string | null;
  hours: GbpRegularHours | null;
  /** The public Google link for "Change on Google" (split-shift hours), when known. */
  googleUrl: string | null | undefined;
  /** A message from the last try, shown on top. */
  error: string | undefined;
  /** The field whose editor should be open (after an error), so the owner sees what to fix. */
  editing: InAppField | undefined;
};

const sendButton =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 text-sm font-semibold text-paper transition active:scale-[0.98] disabled:opacity-60";

/** One detail: what Google shows, and a small form to change it. The form only prepares a change for approval. */
function EditableRow({
  field,
  label,
  value,
  open,
  children,
}: {
  field: InAppField;
  label: string;
  value: string | null;
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={open} className="group rounded-2xl border border-line px-4 py-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-xs font-semibold uppercase tracking-wide text-brand-muted">{label}</span>
          <span className="mt-0.5 block whitespace-pre-line break-words text-sm text-ink">
            {value ?? <span className="text-brand-muted">Not set on Google</span>}
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold text-ink underline group-open:hidden">Change</span>
      </summary>
      <form action={proposeProfileFieldAction} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="field" value={field} />
        {children}
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pendingLabel="Checking…" className={sendButton}>
            Review and send to Google
          </SubmitButton>
          <p className="text-xs text-brand-muted">You confirm on the next screen. Nothing goes to Google before that.</p>
        </div>
      </form>
    </details>
  );
}

/**
 * Phone, website and opening hours of a connected listing, editable in the app (ADR 0042). Each change is
 * prepared as one action the owner confirms next, then read back from Google. Name and address are not
 * here: they stay on Google because changing them the wrong way can get a listing suspended (ADR 0031).
 */
export function ContactOnGoogleCard({ phone, website, hours, googleUrl, error, editing }: Props) {
  return (
    <section id="contact-on-google" className="mt-6 scroll-mt-24 rounded-3xl border border-line bg-card p-5 sm:p-8">
      <h2 className="font-display text-lg font-semibold text-ink">Phone, website and opening hours</h2>
      <p className="mt-1 text-sm text-brand-muted">
        Change these here and we send them to Google after you confirm. It can take about 10 minutes
        to show on Google.
      </p>
      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}
      <div className="mt-5 flex flex-col gap-3">
        <EditableRow field="phone" label="Phone" value={phone} open={editing === "phone"}>
          <label>
            <span className="sr-only">New phone number</span>
            <input
              name="value"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="98765 43210"
              required
              defaultValue={phone ?? ""}
              className={inputClass}
            />
          </label>
        </EditableRow>
        <EditableRow field="website" label="Website" value={website} open={editing === "website"}>
          <label>
            <span className="sr-only">New website</span>
            <input
              name="value"
              type="text"
              inputMode="url"
              autoComplete="url"
              placeholder="mystore.in"
              required
              defaultValue={website ?? ""}
              className={inputClass}
            />
          </label>
        </EditableRow>
        {canEditHoursInApp(hours) ? (
          <EditableRow
            field="hours"
            label="Opening hours"
            value={hours ? formatRegularHours(hours) : null}
            open={editing === "hours"}
          >
            <HoursEditorWithAi defaultHours={hours} aiOn={isLlmConfigured()} />
          </EditableRow>
        ) : (
          <div className="rounded-2xl border border-line px-4 py-3">
            <span className="block text-xs font-semibold uppercase tracking-wide text-brand-muted">Opening hours</span>
            <span className="mt-0.5 block whitespace-pre-line break-words text-sm text-ink">
              {hours ? formatRegularHours(hours) : null}
            </span>
            <p className="mt-2 text-xs text-brand-muted">
              Your hours have a split shift (for example a lunch break) or run past midnight. Change them on Google so
              no period is lost.{" "}
              <a
                href={googleUrl ?? "https://business.google.com"}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-ink underline"
              >
                Change hours on Google
              </a>
            </p>
          </div>
        )}
      </div>
      <p className="mt-4 text-xs text-brand-muted">
        Your business name and address can only be changed on Google, because a wrong change can get a
        listing suspended.{" "}
        <a href="https://business.google.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline">
          Open Google Business Profile
        </a>
      </p>
    </section>
  );
}
