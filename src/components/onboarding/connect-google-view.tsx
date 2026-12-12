import { ChevronRightIcon, MapPinIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HelpButton } from "@/components/onboarding/help-button";
import { ImportReviewForm } from "@/components/onboarding/import-review-form";
import { WizardShell } from "@/components/onboarding/wizard-shell";
import { primaryButtonClass } from "@/components/forms/field";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { buildImportDraft } from "@/server/business/gbp-import-draft";
import {
  findLocationsLinkedElsewhere,
  findLocationsLinkedInOrganization,
} from "@/server/business/gbp-linking";
import { needsOnboarding } from "@/server/business/progress";
import { isLocationResourceName } from "@/server/channels/gbp/connection";
import {
  importGoogleLocationsAction,
  importGoogleProfileAction,
  startGoogleImportAction,
} from "@/server/business/actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { GbpError, GbpNotConnectedError } from "@/server/channels/gbp/errors";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import type { GbpLocation } from "@/server/channels/gbp/types";

type ConnectGoogleViewProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** One-line place summary for the picker, never inventing missing parts. */
function describeLocation(location: GbpLocation): string {
  const place = [location.address?.locality, location.address?.region]
    .filter(Boolean)
    .join(", ");
  return [location.primaryCategory, place].filter(Boolean).join(" · ");
}

function Notice({
  title,
  body,
  manualHref,
}: {
  title: string;
  body: string;
  manualHref: string;
}) {
  return (
    <div className="mx-auto w-full max-w-xl">
      <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        {title}
      </h1>
      <p className="mt-2 text-sm text-brand-muted">{body}</p>
      <Link href={manualHref} className={`${primaryButtonClass} mt-6`}>
        Enter details instead
      </Link>
      <HelpButton />
    </div>
  );
}

/**
 * Import-from-Google flow after the owner has started it: pick a location,
 * then review the imported fields. Honest states throughout: provider off
 * (fail closed), provider error, and "no locations found" all fall back to
 * manual entry, which never depends on Google. Sandbox data is labelled as
 * test data. Reads cost one external listing call plus the cached workspace.
 */
export async function ConnectGoogleView({
  searchParams,
}: ConnectGoogleViewProps) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  // The connect step creates the tenant first; arriving without one means the
  // owner skipped the fork, so send them back to it.
  if (!workspace) redirect("/onboarding");

  const onboarding = needsOnboarding(workspace);
  const manualHref = onboarding ? "/onboarding?path=manual" : "/business";
  const backHref = onboarding ? "/onboarding" : "/dashboard";

  const provider = getGbpProvider();
  if (!provider) {
    return (
      <Notice
        title="Google import is not available yet"
        body="We will switch it on once Google approves FoundNearBy. You can enter your details now and connect Google later."
        manualHref={manualHref}
      />
    );
  }

  const params = await searchParams;
  const error = firstValue(params.error)?.slice(0, 200);
  // Add mode: bring in another Google location as a NEW business (ADR 0024).
  const addMode = firstValue(params.add) === "1" && !onboarding;

  let locations: readonly GbpLocation[];
  try {
    locations = await provider.listLocations({
      organizationId: workspace.organizationId,
    });
  } catch (cause) {
    if (!(cause instanceof GbpError)) throw cause;
    if (cause instanceof GbpNotConnectedError) {
      // First visit, or the owner revoked access: offer to (re)connect.
      return (
        <div className="mx-auto w-full max-w-xl">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Connect your Google account
          </h1>
          <p className="mt-2 text-sm text-brand-muted">
            We will ask Google for permission to read your Business Profile.
            We never change anything on Google without your approval.
          </p>
          <form action={startGoogleImportAction}>
            <button type="submit" className={`${primaryButtonClass} mt-6`}>
              Connect Google
            </button>
          </form>
          <Link
            href={manualHref}
            className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-brand-muted"
          >
            Enter details instead
          </Link>
          <HelpButton />
        </div>
      );
    }
    console.error("GBP list failed", { provider: provider.id, error: cause.name });
    return (
      <Notice
        title="We could not reach Google"
        body="Nothing was changed. Try again in a moment, or enter your details instead."
        manualHref={manualHref}
      />
    );
  }

  if (locations.length === 0) {
    return (
      <Notice
        title="No business profile found"
        body="This Google account does not manage a Business Profile yet. Enter your details now. You can connect Google after you create or claim one."
        manualHref={manualHref}
      />
    );
  }

  // Only offer profiles that are not already linked to another FoundNearBy
  // workspace; the import action enforces the same rule on the server.
  const linkedElsewhere = await findLocationsLinkedElsewhere({
    organizationId: workspace.organizationId,
    provider: provider.id,
    resourceNames: locations.map((location) => location.resourceName),
  });
  const available = locations.filter(
    (location) => !linkedElsewhere.has(location.resourceName)
  );
  // Listings that are already one of this workspace's businesses.
  const ownLinked = await findLocationsLinkedInOrganization({
    organizationId: workspace.organizationId,
    provider: provider.id,
    resourceNames: available.map((location) => location.resourceName),
  });
  const addable = addMode
    ? available.filter((location) => !ownLinked.has(location.resourceName))
    : available;

  if (available.length === 0) {
    return (
      <Notice
        title="These profiles are already in use"
        body="Every profile on this Google account is already linked to another FoundNearBy account. Sign in with that account, or enter your details instead."
        manualHref={manualHref}
      />
    );
  }

  if (addMode && addable.length === 0) {
    return (
      <Notice
        title="Every location is already added"
        body="All the Google locations you can manage are already businesses in FoundNearBy."
        manualHref="/tools/businesses"
      />
    );
  }

  const requested = firstValue(params.location);
  const selected =
    !addMode && available.length === 1
      ? available[0]
      : isLocationResourceName(requested)
        ? addable.find((location) => location.resourceName === requested)
        : undefined;

  const sandboxBanner = provider.isSandbox ? (
    <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
      Connected to {provider.displayName}. These are not real Google profiles.
    </p>
  ) : null;

  if (!selected && addMode) {
    return (
      <WizardShell
        stepNumber={2}
        totalSteps={3}
        title="Add locations"
        description="Tick the Google locations to add. Each becomes its own business with its own reviews, posts and approvals."
        error={error}
        backHref="/tools/businesses"
      >
        {sandboxBanner}
        <form action={importGoogleLocationsAction} className="mt-4">
          <ul className="flex flex-col gap-3">
            {available.map((location) => {
              const own = ownLinked.get(location.resourceName);
              return (
                <li key={location.resourceName}>
                  <div className="flex min-h-16 items-center gap-4 rounded-2xl border border-line bg-card p-4">
                    {own ? (
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-lime/30 text-accent-ink">
                        <MapPinIcon className="size-5" />
                      </span>
                    ) : (
                      <input
                        type="checkbox"
                        name="gbpLocation"
                        value={location.resourceName}
                        id={`loc-${location.resourceName}`}
                        aria-label={`Add ${location.title}`}
                        className="size-6 shrink-0 accent-brand"
                      />
                    )}
                    <label
                      htmlFor={own ? undefined : `loc-${location.resourceName}`}
                      className="min-w-0 flex-1"
                    >
                      <span className="block truncate text-sm font-semibold text-ink">
                        {location.title}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-brand-muted">
                        {describeLocation(location) || "No details on this profile"}
                      </span>
                      {own ? (
                        <span className="mt-1 block text-xs font-medium text-accent-ink">
                          Already added as {own.businessName}
                        </span>
                      ) : null}
                    </label>
                    {own ? null : (
                      <Link
                        href={`/connect-google?add=1&location=${encodeURIComponent(location.resourceName)}`}
                        className="shrink-0 text-xs font-semibold text-brand-muted underline"
                      >
                        Review first
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs text-brand-muted">
            Locations with everything we need are added right away. Any with
            missing details are skipped here; use Review first to fill them in.
          </p>
          <SubmitButton
            pendingLabel="Adding..."
            className={`${primaryButtonClass} mt-4`}
          >
            Add ticked locations
          </SubmitButton>
        </form>
        {linkedElsewhere.size > 0 ? (
          <p className="mt-4 text-center text-xs text-brand-muted">
            {linkedElsewhere.size === 1
              ? "1 other profile on this Google account is already linked to another FoundNearBy account, so it is not shown."
              : `${linkedElsewhere.size} other profiles on this Google account are already linked to other FoundNearBy accounts, so they are not shown.`}
          </p>
        ) : null}
        <HelpButton />
      </WizardShell>
    );
  }

  if (!selected) {
    return (
      <WizardShell
        stepNumber={2}
        totalSteps={3}
        title="Which business is yours?"
        description="Pick the profile you want to bring into FoundNearBy."
        error={error}
        backHref={backHref}
      >
        {sandboxBanner}
        <ul className="mt-4 flex flex-col gap-3">
          {available.map((location) => (
            <li key={location.resourceName}>
              {/* One click: the business is built straight from Google (ADR 0031), no review form. */}
              <form action={importGoogleProfileAction}>
                <input type="hidden" name="gbpLocation" value={location.resourceName} />
                <input type="hidden" name="oneClick" value="1" />
                <button
                  type="submit"
                  className="flex min-h-16 w-full items-center gap-4 rounded-2xl border border-line bg-card p-4 text-left transition active:bg-lime/30"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
                    <MapPinIcon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {location.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-brand-muted">
                      {describeLocation(location) || "No details on this profile"}
                    </span>
                    {location.verification === "verified" ? (
                      <span className="mt-1 block text-xs font-medium text-accent-ink">
                        {/* Test data must never read as a real Google verification. */}
                        {provider.isSandbox ? "Verified (test data)" : "Verified on Google"}
                      </span>
                    ) : location.verification === "unverified" ? (
                      <span className="mt-1 block text-xs font-medium text-brand-muted">
                        Not verified yet
                      </span>
                    ) : null}
                  </span>
                  <ChevronRightIcon className="size-5 shrink-0 text-brand-muted" />
                </button>
              </form>
            </li>
          ))}
        </ul>
        {linkedElsewhere.size > 0 ? (
          <p className="mt-4 text-center text-xs text-brand-muted">
            {linkedElsewhere.size === 1
              ? "1 other profile on this Google account is already linked to another FoundNearBy account, so it is not shown."
              : `${linkedElsewhere.size} other profiles on this Google account are already linked to other FoundNearBy accounts, so they are not shown.`}
          </p>
        ) : null}
        <HelpButton />
      </WizardShell>
    );
  }

  // One listing found (or chosen): confirm with a single click and everything is read from
  // Google (ADR 0031). The review form stays reachable with ?review=1 and in add mode.
  if (!addMode && firstValue(params.review) !== "1") {
    return (
      <>
        <WizardShell
          stepNumber={3}
          totalSteps={3}
          title="We found your business"
          description="Is this your business? We read everything from Google. We never change your Google profile without your approval."
          error={error}
          backHref={available.length > 1 ? "/connect-google" : backHref}
        >
          {sandboxBanner}
          <div className="mt-4 flex items-center gap-4 rounded-2xl border border-line bg-card p-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
              <MapPinIcon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{selected.title}</span>
              <span className="mt-0.5 block truncate text-xs text-brand-muted">
                {describeLocation(selected) || "No details on this profile"}
              </span>
            </span>
          </div>
          <form action={importGoogleProfileAction} className="mt-5">
            <input type="hidden" name="gbpLocation" value={selected.resourceName} />
            <input type="hidden" name="oneClick" value="1" />
            <SubmitButton pendingLabel="Setting up…" className={primaryButtonClass}>
              Use this business
            </SubmitButton>
          </form>
          <Link
            href={`/connect-google?location=${encodeURIComponent(selected.resourceName)}&review=1`}
            className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-brand-muted"
          >
            Review the details first
          </Link>
        </WizardShell>
        <HelpButton />
      </>
    );
  }

  // Add mode starts from a clean slate: another business's saved phone, website
  // or services must never fill this listing's gaps.
  const result = buildImportDraft(selected, addMode ? null : workspace.business);
  return (
    <>
      <WizardShell
        stepNumber={3}
        totalSteps={3}
        title="Check your details"
        description={
          result.missing.length > 0
            ? "We imported what we could. Fill in what is missing, then confirm."
            : "Everything is here. Look it over and confirm."
        }
        error={error}
        backHref={
          addMode
            ? "/connect-google?add=1"
            : available.length > 1
              ? "/connect-google"
              : backHref
        }
      >
        {sandboxBanner}
        <div className="mt-4">
          <ImportReviewForm
            result={result}
            locationResourceName={selected.resourceName}
            providerLabel={provider.displayName}
            addMode={addMode}
          />
        </div>
      </WizardShell>
      <HelpButton />
    </>
  );
}
