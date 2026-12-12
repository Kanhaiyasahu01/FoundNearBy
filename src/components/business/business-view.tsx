import { CheckCircle2Icon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ShareLinksCard } from "@/components/business/share-links-card";
import { CategoryInput } from "@/components/business/category-input";
import { GoogleAttributesCard } from "@/components/business/google-attributes-card";
import { GoogleCategoriesCard } from "@/components/business/google-categories-card";
import { GoogleLinksCard } from "@/components/business/google-links-card";
import { ConnectedProfile } from "@/components/business/connected-profile";
import { ScrollToHash } from "@/components/business/scroll-to-hash";
import { WebsiteCard } from "@/components/website/website-card";
import { HoursEditor } from "@/components/business/hours-editor";
import { ServiceInput } from "@/components/business/service-input";
import { TypeCards } from "@/components/business/type-cards";
import { PageIntro } from "@/components/app/page-intro";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { isInAppField } from "@/server/actions/profile-field-build";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { saveProfileAction } from "@/server/business/actions";
import { suggestServices } from "@/server/business/categories";
import { hasConnectedListing } from "@/server/business/connected";
import { needsOnboarding } from "@/server/business/progress";

type BusinessViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-line bg-card p-5 sm:p-8">
      <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
      {description ? (
        <p className="mt-1 text-sm text-brand-muted">{description}</p>
      ) : null}
      <div className="mt-5 flex flex-col gap-5">{children}</div>
    </section>
  );
}

/** Canonical profile editor: required facts stay required, everything else is optional. */
export async function BusinessView({ searchParams }: BusinessViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  const business = workspace?.business ?? null;
  const location = business?.location ?? null;

  // Same predicate as /dashboard, so these redirects cannot ping-pong.
  if (needsOnboarding(workspace) || !business || !location) {
    redirect("/onboarding");
  }

  const params = await searchParams;
  const error = firstValue(params.error)?.slice(0, 200);
  const saved = firstValue(params.saved) === "1";
  const sent = firstValue(params.sent) === "1";
  const refreshed = firstValue(params.refreshed) === "1";
  const connected = hasConnectedListing(location);
  const categoryError = firstValue(params.catError)?.slice(0, 200);
  const attributeError = firstValue(params.attrError)?.slice(0, 200);
  const linkError = firstValue(params.linkError)?.slice(0, 200);
  const contactError = firstValue(params.contactError)?.slice(0, 200);
  const editingParam = firstValue(params.edit);
  const editing = isInAppField(editingParam) ? editingParam : undefined;
  const aiSuggestions = firstValue(params.ai)?.slice(0, 4000);
  const googleUrl = location.channels.find(
    (channel) => channel.channel === "GOOGLE_BUSINESS_PROFILE"
  )?.url;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <ScrollToHash />
      <PageIntro
        eyebrow="Business profile"
        title="Your business details"
        description="This is the single source of truth FoundNearBy uses everywhere. Only the basics are required."
      />

      <p className="mt-4 text-sm text-brand-muted">
        Managing more than one location?{" "}
        <Link href="/businesses" className="font-semibold text-ink underline">
          Switch businesses
        </Link>
        .
      </p>
      <p className="mt-1 text-sm text-brand-muted">
        Edited your Google profile?{" "}
        <Link href="/tools/changes" className="font-semibold text-ink underline">
          See changes on Google
        </Link>
        .
      </p>

      {saved ? (
        <p
          role="status"
          className="mt-6 flex items-center gap-2 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          <CheckCircle2Icon className="size-4" />
          Saved.
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="mt-6 rounded-xl bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          {error}
        </p>
      ) : null}

      {sent ? (
        <p
          role="status"
          className="mt-6 flex items-center gap-2 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          <CheckCircle2Icon className="size-4" />
          Sent to Google. We confirm it by reading it back; follow it in{" "}
          <Link href="/actions" className="underline">
            Actions
          </Link>
          .
        </p>
      ) : null}

      {refreshed ? (
        <p
          role="status"
          className="mt-6 rounded-xl bg-lime/50 px-4 py-3 text-sm font-medium text-accent-ink"
        >
          Checking Google now. What you see here updates in a minute.
        </p>
      ) : null}

      {/* The anchors sit on these wrappers, which are in the first HTML, not inside the cards: each card streams in
          later behind a Suspense boundary, so an anchor inside it would not exist yet when the page scrolls. */}
      <div id="google-categories" className="mt-6 scroll-mt-24">
        <GoogleCategoriesCard error={categoryError} />
      </div>

      <div id="google-attributes" className="mt-6 scroll-mt-24">
        <GoogleAttributesCard error={attributeError} ai={aiSuggestions} />
      </div>

      <div id="google-links" className="mt-6 scroll-mt-24">
        <GoogleLinksCard error={linkError} />
      </div>

      <Suspense fallback={null}>
        <div className="mt-6 empty:hidden">
          <ShareLinksCard businessId={business.id} businessName={business.name} />
        </div>
      </Suspense>

      <Suspense fallback={null}>
        <div id="website" className="mt-6 scroll-mt-24 empty:hidden">
          <WebsiteCard businessId={business.id} />
        </div>
      </Suspense>

      {connected ? (
        <ConnectedProfile
          business={business}
          location={location}
          googleUrl={googleUrl}
          contactError={contactError}
          editing={editing}
        />
      ) : (
      <form action={saveProfileAction} className="mt-6 flex flex-col gap-5">
        <Section title="Basics">
          <Field label="Business name" htmlFor="name">
            <input
              id="name"
              name="name"
              defaultValue={business.name}
              required
              className={inputClass}
            />
          </Field>
          <Field label="Category" htmlFor="category">
            <CategoryInput defaultValue={business.category} />
          </Field>
          <TypeCards defaultValue={business.type} />
          <Field
            label="Short description"
            htmlFor="description"
            optional
            hint="Two or three sentences in your own words. We never invent details."
          >
            <textarea
              id="description"
              name="description"
              defaultValue={business.description ?? ""}
              rows={3}
              maxLength={600}
              className={`${inputClass} h-auto py-3`}
            />
          </Field>
        </Section>

        <Section title="Location">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="City" htmlFor="city">
              <input
                id="city"
                name="city"
                defaultValue={location.city}
                required
                className={inputClass}
              />
            </Field>
            <Field label="Area or locality" htmlFor="locality" optional>
              <input
                id="locality"
                name="locality"
                defaultValue={location.locality ?? ""}
                className={inputClass}
              />
            </Field>
          </div>
          <Field
            label="Full address"
            htmlFor="address"
            optional
            hint="Skip this if you travel to customers."
          >
            <input
              id="address"
              name="address"
              defaultValue={location.address ?? ""}
              autoComplete="street-address"
              className={inputClass}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="State" htmlFor="state" optional>
              <input
                id="state"
                name="state"
                defaultValue={location.state ?? ""}
                autoComplete="address-level1"
                className={inputClass}
              />
            </Field>
            <Field label="PIN code" htmlFor="postalCode" optional>
              <input
                id="postalCode"
                name="postalCode"
                defaultValue={location.postalCode ?? ""}
                inputMode="numeric"
                autoComplete="postal-code"
                className={inputClass}
              />
            </Field>
          </div>
        </Section>

        <Section
          title="Opening hours"
          description="Shown on Google when you approve a sync. Leave days unchecked if closed."
        >
          <HoursEditor defaultHours={location.regularHours} />
        </Section>

        <Section title="Services" description="Add as many as you like.">
          <ServiceInput
            defaultServices={business.services.map((service) => service.name)}
            suggestions={suggestServices(business.category)}
          />
        </Section>

        <Section
          title="Contact"
          description="At least one of phone or WhatsApp is needed so customers can reach you."
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Phone" htmlFor="phone">
              <input
                id="phone"
                name="phone"
                type="tel"
                inputMode="tel"
                defaultValue={location.phone ?? ""}
                autoComplete="tel"
                className={inputClass}
              />
            </Field>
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
          </div>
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
        </Section>

        <Section
          title="Online presence"
          description="Optional. These help us audit your visibility later."
        >
          <Field label="Website" htmlFor="website" optional>
            <input
              id="website"
              name="website"
              defaultValue={business.website ?? ""}
              inputMode="url"
              autoComplete="url"
              className={inputClass}
            />
          </Field>
          <Field
            label="Google Maps / Business Profile link"
            htmlFor="googleProfileUrl"
            optional
            hint="We only save this link. Connecting Google for updates comes later, with your approval."
          >
            <input
              id="googleProfileUrl"
              name="googleProfileUrl"
              defaultValue={googleUrl ?? ""}
              className={inputClass}
            />
          </Field>
        </Section>

        {/*
          Sticky save bar: on phones it floats just above the tab bar so the
          primary action is always in the thumb zone, however long the form is.
        */}
        <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 rounded-full bg-paper/90 p-1.5 shadow-lg ring-1 ring-black/[0.06] backdrop-blur md:static md:bg-transparent md:p-0 md:shadow-none md:ring-0">
          <SubmitButton pendingLabel="Saving…" className={primaryButtonClass}>
            Save changes
          </SubmitButton>
        </div>
      </form>
      )}
    </div>
  );
}
