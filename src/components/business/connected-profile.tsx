import { CategoryInput } from "@/components/business/category-input";
import { ContactOnGoogleCard } from "@/components/business/contact-on-google-card";
import type { InAppField } from "@/server/actions/profile-field-build";
import { prepareServicesFromBusinessAction } from "@/server/actions/service-proposal-actions";
import { prepareDescriptionNowAction } from "@/server/improvements/description-actions";
import { isLlmConfigured } from "@/server/llm/config";
import { ServiceInput } from "@/components/business/service-input";
import { TypeCards } from "@/components/business/type-cards";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { BusinessSnapshot } from "@/server/business/access";
import { refreshFromGoogleAction, saveProfileAction } from "@/server/business/actions";
import { suggestServices } from "@/server/business/categories";

type Props = {
  business: BusinessSnapshot;
  location: NonNullable<BusinessSnapshot["location"]>;
  /** Public Google listing link, when we have one. */
  googleUrl: string | null | undefined;
  /** A message from the last phone, website or hours change, and which one to leave open. */
  contactError: string | undefined;
  editing: InAppField | undefined;
};

const quietButton =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition active:scale-[0.98] disabled:opacity-60";

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-brand-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-ink">
        {value ?? <span className="text-brand-muted">Not set on Google</span>}
      </dd>
    </div>
  );
}

/**
 * The profile of a listing connected to Google (ADR 0031): what Google shows, read-only, with a
 * link to edit it there, then the few fields FoundNearBy itself owns. Name, description, address,
 * phone, website and hours are refreshed from Google by the daily check, so they are not
 * editable here (a leading competitor never edits them either).
 */
export function ConnectedProfile({ business, location, googleUrl, contactError, editing }: Props) {
  const address = [location.address, location.locality, location.city, location.state, location.postalCode]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <section id="from-google" className="mt-6 scroll-mt-24 rounded-3xl border border-line bg-card p-5 sm:p-8">
        <h2 className="font-display text-lg font-semibold text-ink">From Google</h2>
        <p className="mt-1 text-sm text-brand-muted">
          This is how your Google profile looks. It is refreshed every day and after anything you
          approve here. Your name and address can only be changed on Google; we never change them.
          Your phone, website and opening hours are below, where you can change them here.
        </p>
        <dl className="mt-5 flex flex-col gap-4">
          <Row label="Business name" value={business.name} />
          <Row label="Description" value={business.description} />
          <Row label="Address" value={address || null} />
        </dl>
        <div className="mt-5 flex flex-wrap gap-2">
          {isLlmConfigured() ? (
            <form action={prepareDescriptionNowAction}>
              <SubmitButton pendingLabel="Writing…" className={quietButton}>
                Write a better description with AI
              </SubmitButton>
            </form>
          ) : null}
          <a
            href={googleUrl ?? "https://business.google.com"}
            target="_blank"
            rel="noopener noreferrer"
            className={quietButton}
          >
            Edit on Google
          </a>
          <form action={refreshFromGoogleAction}>
            <SubmitButton pendingLabel="Refreshing…" className={quietButton}>
              Refresh from Google
            </SubmitButton>
          </form>
        </div>
      </section>

      <ContactOnGoogleCard
        phone={location.phone}
        website={business.website}
        hours={location.regularHours}
        googleUrl={googleUrl}
        error={contactError}
        editing={editing}
      />

      <form action={saveProfileAction} className="mt-6 flex flex-col gap-5">
        <section id="business-details" className="scroll-mt-24 rounded-3xl border border-line bg-card p-5 sm:p-8">
          <h2 className="font-display text-lg font-semibold text-ink">Your details</h2>
          <p className="mt-1 text-sm text-brand-muted">
            These are kept in FoundNearBy. The category label guides the safety checks on replies and
            posts; it does not change your Google category.
          </p>
          <div className="mt-5 flex flex-col gap-5">
            <Field label="Category label" htmlFor="category">
              <CategoryInput defaultValue={business.category} />
            </Field>
            <TypeCards defaultValue={business.type} />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="WhatsApp" htmlFor="whatsapp" optional>
                <input
                  id="whatsapp"
                  name="whatsapp"
                  type="tel"
                  inputMode="tel"
                  defaultValue={location.whatsapp ?? ""}
                  className={inputClass}
                />
              </Field>
              <Field label="Email" htmlFor="email" optional>
                <input
                  id="email"
                  name="email"
                  type="email"
                  defaultValue={location.email ?? ""}
                  autoComplete="email"
                  className={inputClass}
                />
              </Field>
            </div>
          </div>
        </section>

        <section id="business-services" className="scroll-mt-24 rounded-3xl border border-line bg-card p-5 sm:p-8">
          <h2 className="font-display text-lg font-semibold text-ink">Services</h2>
          <p className="mt-1 text-sm text-brand-muted">
            Services on your Google profile are added here automatically. A service you add here is
            suggested to Google for your approval.
          </p>
          {isLlmConfigured() ? (
            <div className="mt-4">
              {/* Inside the profile form, so a plain button with its own action, never a second form. */}
              <SubmitButton formAction={prepareServicesFromBusinessAction} formNoValidate pendingLabel="Writing…" className={quietButton}>
                Write with AI
              </SubmitButton>
              <p className="mt-1.5 text-xs text-brand-muted">
                AI offers the services Google lists for your category and points at the ones your profile already
                mentions. You tick the ones you really offer, then approve.
              </p>
            </div>
          ) : null}
          <div className="mt-5">
            <ServiceInput
              defaultServices={business.services.map((service) => service.name)}
              suggestions={suggestServices(business.category)}
            />
          </div>
        </section>

        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 rounded-full bg-paper/90 p-1.5 shadow-lg ring-1 ring-black/[0.06] backdrop-blur md:static md:bg-transparent md:p-0 md:shadow-none md:ring-0">
          <SubmitButton pendingLabel="Saving…" className={primaryButtonClass}>
            Save changes
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
