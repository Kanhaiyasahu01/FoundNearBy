import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CategoryServicesFields } from "@/components/business/category-services-fields";
import { TypeCards } from "@/components/business/type-cards";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { importGoogleProfileAction } from "@/server/business/actions";
import { BUSINESS_CATEGORIES } from "@/server/business/categories";
import type {
  ImportDraftResult,
  ImportedFieldKey,
  MissingStarterField,
} from "@/server/business/gbp-import-draft";

type ImportReviewFormProps = {
  result: ImportDraftResult;
  /** Resource name of the chosen location; re-verified server-side on submit. */
  locationResourceName: string;
  /** Provider label for provenance tags, e.g. "GBP Sandbox (test data)". */
  providerLabel: string;
  /** Create another business instead of filling in the active one. */
  addMode?: boolean;
};

type GroupKey = "identity" | "offer" | "contact";

/** Which required fields belong to which visual group. */
const GROUP_OF: Record<MissingStarterField, GroupKey> = {
  name: "identity",
  city: "identity",
  category: "offer",
  type: "offer",
  services: "offer",
  contact: "contact",
};

/**
 * Review of an imported Google profile. Everything the provider gave is
 * prefilled, tagged and editable; groups with a missing REQUIRED fact come
 * first and open, so the owner is only really asked for what is missing. All
 * inputs live in one form, so collapsed sections still submit. Nothing is saved
 * until the owner confirms.
 */
export function ImportReviewForm({
  result,
  locationResourceName,
  providerLabel,
  addMode = false,
}: ImportReviewFormProps) {
  const { draft, imported, missing } = result;
  const tag = (key: ImportedFieldKey) => (imported.has(key) ? "Imported" : undefined);
  const needsGroups = new Set(missing.map((key) => GROUP_OF[key]));

  const groups: Record<GroupKey, ReactNode> = {
    identity: (
      <>
        <Field label="Business name" htmlFor="name" badge={tag("name")}>
          <input
            id="name"
            name="name"
            defaultValue={draft.name}
            autoComplete="organization"
            required
            className={inputClass}
          />
        </Field>
        <Field label="City" htmlFor="city" badge={tag("city")}>
          <input
            id="city"
            name="city"
            defaultValue={draft.city}
            autoComplete="address-level2"
            required
            className={inputClass}
          />
        </Field>
      </>
    ),
    offer: (
      <CategoryServicesFields
        catalog={BUSINESS_CATEGORIES}
        defaultCategory={draft.category}
        defaultServices={draft.services}
        categoryBadge={tag("category")}
        servicesBadge={tag("services")}
      >
        <TypeCards defaultValue={draft.type ?? undefined} />
      </CategoryServicesFields>
    ),
    contact: (
      <>
        <Field
          label="Phone number"
          htmlFor="phone"
          badge={tag("phone")}
          hint="Add a phone or WhatsApp number. Either one is enough."
        >
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            defaultValue={draft.phone}
            placeholder="98765 43210"
            autoComplete="tel"
            className={inputClass}
          />
        </Field>
        <Field label="WhatsApp number" htmlFor="whatsapp" optional>
          <input
            id="whatsapp"
            name="whatsapp"
            type="tel"
            inputMode="tel"
            defaultValue={draft.whatsapp}
            placeholder="98765 43210"
            className={inputClass}
          />
        </Field>
      </>
    ),
  };

  const order: GroupKey[] = ["identity", "offer", "contact"];
  const needed = order.filter((key) => needsGroups.has(key));
  const ready = order.filter((key) => !needsGroups.has(key));

  return (
    <form action={importGoogleProfileAction} className="flex flex-col gap-5">
      <input type="hidden" name="gbpLocation" value={locationResourceName} />
      {addMode ? <input type="hidden" name="mode" value="new" /> : null}

      {needed.length > 0 ? (
        <section className="flex flex-col gap-5 rounded-2xl border-2 border-ink bg-card p-4">
          <h2 className="text-sm font-semibold text-ink">
            We still need a few things
          </h2>
          {needed.map((key) => (
            <div key={key} className="flex flex-col gap-5">
              {groups[key]}
            </div>
          ))}
        </section>
      ) : (
        <p className="rounded-2xl bg-lime/40 px-4 py-3 text-sm font-medium text-accent-ink">
          Everything we need came from {providerLabel}. Check it and confirm.
        </p>
      )}

      <details
        className="rounded-2xl border border-line bg-paper/60 p-4"
        open={needed.length === 0}
      >
        <summary className="cursor-pointer text-sm font-semibold text-ink">
          Imported details
          <span className="ml-2 text-xs font-medium text-brand-muted">
            Tap to review or edit
          </span>
        </summary>
        <div className="mt-4 flex flex-col gap-5">
          {ready.map((key) => (
            <div key={key} className="flex flex-col gap-5">
              {groups[key]}
            </div>
          ))}
          <Field label="Area or locality" htmlFor="locality" optional>
            <input
              id="locality"
              name="locality"
              defaultValue={draft.locality}
              className={inputClass}
            />
          </Field>
          <Field
            label="Full address"
            htmlFor="address"
            optional
            badge={tag("address")}
            hint="Leave empty if you travel to customers."
          >
            <input
              id="address"
              name="address"
              defaultValue={draft.address}
              autoComplete="street-address"
              className={inputClass}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="State" htmlFor="state" optional badge={tag("state")}>
              <input
                id="state"
                name="state"
                defaultValue={draft.state}
                autoComplete="address-level1"
                className={inputClass}
              />
            </Field>
            <Field
              label="PIN code"
              htmlFor="postalCode"
              optional
              badge={tag("postalCode")}
            >
              <input
                id="postalCode"
                name="postalCode"
                defaultValue={draft.postalCode}
                inputMode="numeric"
                autoComplete="postal-code"
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Email" htmlFor="email" optional>
            <input
              id="email"
              name="email"
              type="email"
              defaultValue={draft.email}
              autoComplete="email"
              className={inputClass}
            />
          </Field>
          <Field label="Website" htmlFor="website" optional badge={tag("website")}>
            <input
              id="website"
              name="website"
              defaultValue={draft.website}
              inputMode="url"
              autoComplete="url"
              className={inputClass}
            />
          </Field>
          <Field
            label="Short description"
            htmlFor="description"
            optional
            badge={tag("description")}
          >
            <textarea
              id="description"
              name="description"
              defaultValue={draft.description}
              rows={3}
              maxLength={600}
              className={`${inputClass} h-auto py-3`}
            />
          </Field>
        </div>
      </details>

      <SubmitButton pendingLabel="Saving…" className={primaryButtonClass}>
        Confirm and continue
        <CheckIcon className="size-4" />
      </SubmitButton>
      <p className="text-center text-xs text-brand-muted">
        We only read your Google profile. Nothing is changed on Google.
      </p>
    </form>
  );
}
