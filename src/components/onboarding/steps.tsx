import { ArrowRightIcon, CheckIcon } from "lucide-react";
import { CategoryServicesFields } from "@/components/business/category-services-fields";
import { TypeCards } from "@/components/business/type-cards";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { BusinessType } from "@/generated/prisma/enums";
import {
  saveBasicsAction,
  saveContactAction,
  saveOfferAction,
} from "@/server/business/actions";
import { BUSINESS_CATEGORIES } from "@/server/business/categories";

type BasicsStepProps = { defaultName?: string; defaultCity?: string };

/** Manual step 1: only a name and a city. Nothing else is needed to start. */
export function BasicsStep({ defaultName, defaultCity }: BasicsStepProps) {
  return (
    <form action={saveBasicsAction} className="flex flex-col gap-5">
      <Field label="Business name" htmlFor="name" hint="You can change this later.">
        <input
          id="name"
          name="name"
          defaultValue={defaultName}
          placeholder="e.g. Sharma Hair Studio"
          autoComplete="organization"
          required
          className={inputClass}
        />
      </Field>
      <Field label="City" htmlFor="city">
        <input
          id="city"
          name="city"
          defaultValue={defaultCity}
          placeholder="e.g. Pune"
          autoComplete="address-level2"
          required
          className={inputClass}
        />
      </Field>
      <SubmitButton pendingLabel="Saving…" className={primaryButtonClass}>
        Continue
        <ArrowRightIcon className="size-4" />
      </SubmitButton>
    </form>
  );
}

type OfferStepProps = {
  defaultCategory?: string;
  defaultType?: BusinessType;
  defaultServices: readonly string[];
};

/**
 * Manual step 2: what kind of business, how customers reach it (one tap), and
 * a few services. Suggestions follow the typed category, so it is mostly taps.
 */
export function OfferStep({
  defaultCategory,
  defaultType,
  defaultServices,
}: OfferStepProps) {
  return (
    <form action={saveOfferAction} className="flex flex-col gap-5">
      <CategoryServicesFields
        catalog={BUSINESS_CATEGORIES}
        defaultCategory={defaultCategory}
        defaultServices={defaultServices}
      >
        <TypeCards defaultValue={defaultType} />
      </CategoryServicesFields>
      <SubmitButton pendingLabel="Saving…" className={primaryButtonClass}>
        Continue
        <ArrowRightIcon className="size-4" />
      </SubmitButton>
    </form>
  );
}

type ContactStepProps = {
  defaultPhone?: string | null;
  defaultWhatsapp?: string | null;
  defaultWebsite?: string | null;
  defaultGoogleUrl?: string | null;
};

/**
 * Manual step 3: one way to reach the business. Website and Google link are
 * tucked into an optional section so they can never become a blocker; Google
 * is connected properly later, with the owner's approval.
 */
export function ContactStep({
  defaultPhone,
  defaultWhatsapp,
  defaultWebsite,
  defaultGoogleUrl,
}: ContactStepProps) {
  return (
    <form action={saveContactAction} className="flex flex-col gap-5">
      <Field
        label="Phone number"
        htmlFor="phone"
        hint="Add a phone or WhatsApp number — either one is enough."
      >
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          defaultValue={defaultPhone ?? ""}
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
          defaultValue={defaultWhatsapp ?? ""}
          placeholder="98765 43210"
          className={inputClass}
        />
      </Field>

      <details
        className="group rounded-2xl border border-line bg-paper/60 p-4"
        open={Boolean(defaultWebsite || defaultGoogleUrl)}
      >
        <summary className="cursor-pointer text-sm font-semibold text-ink">
          Already online? Add your links
          <span className="ml-2 text-xs font-medium text-brand-muted">
            Optional
          </span>
        </summary>
        <div className="mt-4 flex flex-col gap-4">
          <Field label="Website" htmlFor="website" optional>
            <input
              id="website"
              name="website"
              defaultValue={defaultWebsite ?? ""}
              placeholder="mysalon.in"
              inputMode="url"
              autoComplete="url"
              className={inputClass}
            />
          </Field>
          <Field
            label="Google Maps / Business Profile link"
            htmlFor="googleProfileUrl"
            optional
            hint="We only save this link. You can connect Google from your dashboard later, and nothing changes on Google without your approval."
          >
            <input
              id="googleProfileUrl"
              name="googleProfileUrl"
              defaultValue={defaultGoogleUrl ?? ""}
              placeholder="Paste your Google Maps link"
              className={inputClass}
            />
          </Field>
        </div>
      </details>

      <SubmitButton pendingLabel="Finishing…" className={primaryButtonClass}>
        Finish setup
        <CheckIcon className="size-4" />
      </SubmitButton>
      <p className="text-center text-xs text-brand-muted">
        Photos, opening hours and more can be added anytime from your dashboard.
      </p>
    </form>
  );
}
