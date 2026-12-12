import { inputClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { parseServiceValue } from "@/server/actions/payload";
import { startsTicked } from "@/server/actions/service-suggest";
import { draftServiceDescriptionsAction } from "@/server/actions/service-draft-actions";
import { GBP_SERVICE_DESCRIPTION_MAX } from "@/server/channels/gbp/types";

type Props = {
  /** The stored services value of the action (the services we propose to add). */
  value: string;
  /** True when AI writing is switched on, so the draft button is offered. */
  canDraft?: boolean;
  /** The ticks the owner had before asking for descriptions; absent means the start ticks. */
  ticked?: ReadonlySet<number> | null;
};

/**
 * The services FoundNearBy proposes to add to Google, each with a tick box (all
 * ticked to start) and an optional description you can write or edit. Untick any
 * you do not want, then approve: only ticked services are sent. Rows are matched
 * to the proposal by position, so the server never trusts a name from the form,
 * and every description is checked again on the server (no links, a length limit,
 * and the healthcare or legal rules for your category). "Draft descriptions with
 * AI" fills only the empty boxes (never text you typed) and approves nothing; you
 * read and edit the drafts, then approve. Plain form fields, so it works without
 * any script, with 48px-tall tick rows for thumbs.
 */
export function ServicesChecklist({ value, canDraft = false, ticked = null }: Props) {
  const services = parseServiceValue(value);
  if (!services) {
    return (
      <p className="text-sm text-brand-muted">
        These services could not be read. Run Check my Google profile again.
      </p>
    );
  }
  const someEmpty = services.add.some((service) => !service.description);
  // A proposal built from the services Google lists for the category: nothing is claimed for the owner.
  const fromGoogleList = services.add.some((service) => service.source === "google_list");

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-semibold text-ink">
        {fromGoogleList ? "Services Google lists for your category" : "Services we will add to Google"}
      </legend>
      {fromGoogleList ? (
        <p className="text-xs font-medium text-ink">
          Tick only the services your business really offers. Only the ones your own profile text says are ticked to
          start. Skip any you already list under another name.
        </p>
      ) : null}
      <p className="text-xs text-brand-muted">
        {fromGoogleList ? "Leave the rest unticked." : "Untick any you do not want."} A short description is optional: say
        what the service is, in plain facts. No prices, links or promises. Existing services on Google are never changed
        or removed.
      </p>
      <ul className="mt-1 flex flex-col gap-3">
        {services.add.map((service, index) => (
          <li
            key={service.name}
            className="rounded-2xl border border-line bg-card px-4 py-3"
          >
            <label className="flex min-h-12 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="service"
                value={index}
                defaultChecked={ticked ? ticked.has(index) : startsTicked(service)}
                className="size-5 shrink-0 accent-brand"
              />
              <span className="text-sm font-medium text-ink">{service.name}</span>
            </label>
            {service.evidence ? (
              <p className="ml-8 text-xs text-brand-muted">From your profile: &ldquo;{service.evidence}&rdquo;</p>
            ) : null}
            <label className="mt-1 block">
              <span className="sr-only">Description for {service.name}</span>
              <textarea
                name={`description_${index}`}
                defaultValue={service.description ?? ""}
                rows={2}
                maxLength={GBP_SERVICE_DESCRIPTION_MAX}
                placeholder="Optional description"
                className={`${inputClass} h-auto py-2 text-sm`}
              />
            </label>
          </li>
        ))}
      </ul>
      {canDraft && someEmpty ? (
        <div className="mt-1">
          <SubmitButton
            formAction={draftServiceDescriptionsAction}
            formNoValidate
            pendingLabel="Writing…"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60"
          >
            Write descriptions for the ticked services with AI
          </SubmitButton>
          <p className="mt-1 text-xs text-brand-muted">
            Tick the services you offer first. AI writes a description only for the ticked ones, and only where the box
            is empty, from the facts in your profile. It never states prices or awards. Services you leave unticked are
            not sent to Google and get no AI text; you can add them later. You read and edit, then approve.
          </p>
        </div>
      ) : null}
    </fieldset>
  );
}
