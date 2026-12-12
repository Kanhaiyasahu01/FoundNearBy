"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z, type ZodError } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import {
  assertBusinessInWorkspace,
  getWorkspace,
  type BusinessSnapshot,
} from "@/server/business/access";
import { writeActiveBusinessCookie } from "@/server/business/active-business";
import {
  importReadyLocations,
  remainingBusinessSlots,
} from "@/server/business/gbp-bulk-import";
import { planBulkImport } from "@/server/business/gbp-bulk-plan";
import {
  GbpBusinessLinkedToOtherListingError,
  GbpListingAlreadyLinkedError,
  saveImportedProfile,
} from "@/server/business/gbp-import";
import {
  findLocationsLinkedElsewhere,
  findLocationsLinkedInOrganization,
} from "@/server/business/gbp-linking";
import {
  ensureOrganization,
  saveBasics,
  saveContact,
  saveOffer,
  saveOwnerProfileFields,
  saveProfile,
} from "@/server/business/onboarding";
import { queueGbpCheck, requestGbpCheck } from "@/server/actions/gbp-schedule";
import { queueReviewsSync } from "@/server/reputation/schedule";
import {
  buildGoogleFirstProfile,
  mergeWithExistingBusiness,
} from "@/server/business/gbp-first-profile";
import { emitProfileReady } from "@/server/business/profile-ready";
import {
  basicsSchema,
  connectedProfileSchema,
  contactSchema,
  offerSchema,
  profileSchema,
} from "@/server/business/schemas";
import { hasConnectedListing } from "@/server/business/connected";
import { normalizePhone } from "@/server/business/contact-format";
import { GbpError } from "@/server/channels/gbp/errors";
import type { GbpLocation } from "@/server/channels/gbp/types";
import { isLocationResourceName } from "@/server/channels/gbp/connection";
import { getGbpProvider } from "@/server/channels/gbp/factory";
import {
  GBP_OAUTH_COOKIE,
  gbpOAuthCookieOptions,
} from "@/server/channels/gbp/oauth/pending-cookie";
import { OnboardingStatus } from "@/generated/prisma/enums";

const BUSINESS_ROLES = [UserRole.OWNER, UserRole.AGENCY] as const;

type BusinessWithLocation = BusinessSnapshot & {
  location: NonNullable<BusinessSnapshot["location"]>;
};

/** Read plain string fields from a form; missing inputs become "" so zod sees a string. */
function readFields(formData: FormData, keys: readonly string[]) {
  return Object.fromEntries(
    keys.map((key) => {
      const value = formData.get(key);
      return [key, typeof value === "string" ? value : ""];
    })
  );
}

/**
 * Every text field `profileSchema` reads. Shared by the profile editor and the
 * Google import review so the two forms cannot drift: a field missing here
 * reaches zod as `undefined` and fails the whole submit.
 */
const PROFILE_FIELDS = [
  "name",
  "category",
  "type",
  "city",
  "locality",
  "description",
  "state",
  "postalCode",
  "address",
  "phone",
  "whatsapp",
  "email",
  "website",
  "googleProfileUrl",
  "regularHours",
] as const;

/** Raw `profileSchema` input from a submitted profile form. */
function readProfileForm(formData: FormData) {
  return {
    ...readFields(formData, PROFILE_FIELDS),
    services: formData.getAll("services").map(String),
  };
}

/** Append `error=` to a path that may already carry a query string. */
function withError(path: string, message: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`;
}

/**
 * Bounce back to a page with a validation message. Messages come only from our
 * own schemas (never raw input), so it is safe to show them in the URL.
 */
function redirectWithError(path: string, error: ZodError): never {
  const message = error.issues[0]?.message ?? "Please check the form and try again";
  redirect(withError(path, message));
}

/**
 * Resolve the caller's business or send them back to the wizard, which then
 * shows the right step. Prevents out-of-order or forged step submissions.
 */
async function requireBusiness(): Promise<BusinessSnapshot> {
  await requireRole(BUSINESS_ROLES);
  const business = (await getWorkspace())?.business ?? null;
  if (!business) redirect("/onboarding");
  return business;
}

/** Like requireBusiness, but also guarantees step 1 (the location) is done. */
async function requireBusinessWithLocation(): Promise<BusinessWithLocation> {
  const business = await requireBusiness();
  if (!business.location) redirect("/onboarding");
  return { ...business, location: business.location };
}

/** Manual step 1: business name + city. Creates the tenant on first save. */
export async function saveBasicsAction(formData: FormData): Promise<void> {
  const user = await requireRole(BUSINESS_ROLES);
  const parsed = basicsSchema.safeParse(readFields(formData, ["name", "city"]));
  if (!parsed.success) redirectWithError("/onboarding?path=manual", parsed.error);

  await saveBasics(user.id, await getWorkspace(), parsed.data);
  redirect("/onboarding");
}

/** Manual step 2: category, business type and services (one or more `services` fields). */
export async function saveOfferAction(formData: FormData): Promise<void> {
  const business = await requireBusinessWithLocation();
  const parsed = offerSchema.safeParse({
    ...readFields(formData, ["category", "type"]),
    services: formData.getAll("services").map(String),
  });
  if (!parsed.success) redirectWithError("/onboarding", parsed.error);

  await saveOffer(business, parsed.data);
  redirect("/onboarding");
}

/** Manual step 3: contact. Finishing it completes onboarding and starts the first audit. */
export async function saveContactAction(formData: FormData): Promise<void> {
  const business = await requireBusinessWithLocation();
  if (!business.category || business.services.length === 0) redirect("/onboarding");

  const parsed = contactSchema.safeParse(
    readFields(formData, ["phone", "whatsapp", "website", "googleProfileUrl"])
  );
  if (!parsed.success) redirectWithError("/onboarding", parsed.error);

  await saveContact(business, parsed.data);
  emitProfileReady(business.id);
  redirect("/dashboard");
}

/**
 * "Refresh from Google": queue the daily check now (it reads Google, records what changed and
 * refreshes our copy). Reads Google and writes only our database.
 */
export async function refreshFromGoogleAction(): Promise<void> {
  const business = await requireBusinessWithLocation();
  await requestGbpCheck(business);
  redirect("/business?refreshed=1");
}

/** /business: edit the whole canonical profile. */
export async function saveProfileAction(formData: FormData): Promise<void> {
  const business = await requireBusinessWithLocation();

  // A listing connected to Google leads (ADR 0031): only the fields FoundNearBy owns are
  // read from the form. A posted name, description, website, phone, hours or address is
  // IGNORED here (not just hidden in the page), so a stale or forged post cannot be
  // overwritten back onto Google's facts by the next sync.
  if (hasConnectedListing(business.location)) {
    const owned = connectedProfileSchema.safeParse({
      ...readFields(formData, ["category", "type", "whatsapp", "email"]),
      services: formData.getAll("services").map(String),
    });
    if (!owned.success) redirectWithError("/business", owned.error);
    // The entry gate needs a way for customers to reach the business.
    if (!business.location.phone && !owned.data.whatsapp) {
      redirect(
        withError("/business", "Your Google profile has no phone number. Add a WhatsApp number so customers can reach you.")
      );
    }
    await saveOwnerProfileFields(business, owned.data);
    // Services the owner added are still proposed to Google (with approval) by the next check.
    await requestGbpCheck(business);
    redirect("/business?saved=1");
  }

  const parsed = profileSchema.safeParse(readProfileForm(formData));
  if (!parsed.success) redirectWithError("/business", parsed.error);

  await saveProfile(business, parsed.data);
  // If a Google listing is linked, look for differences the owner may want to push.
  await requestGbpCheck(business);
  redirect("/business?saved=1");
}

/**
 * Begin "Import from Google". Fails closed to the manual path when no GBP
 * provider is configured. The provider decides what connecting means: a
 * server-side token is ready immediately, an owner who already consented goes
 * straight to the picker, and a first-time owner is sent to the consent screen.
 */
export async function startGoogleImportAction(): Promise<void> {
  const user = await requireRole(BUSINESS_ROLES);
  const provider = getGbpProvider();
  if (!provider) {
    redirect(
      withError("/onboarding", "Importing from Google is not available yet. Enter your details instead.")
    );
  }

  const workspace = await getWorkspace();
  const organizationId = await ensureOrganization(
    user.id,
    workspace,
    user.name?.trim() || "My business"
  );

  let consentUrl: string | null = null;
  try {
    const start = await provider.beginConnect({ organizationId });
    if (start.kind === "redirect") {
      // The encrypted PKCE/state payload rides in an httpOnly cookie scoped to
      // the callback route; the provider re-checks it when the owner returns.
      (await cookies()).set(
        GBP_OAUTH_COOKIE,
        start.pending,
        gbpOAuthCookieOptions()
      );
      consentUrl = start.url;
    }
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    console.error("GBP connect failed", { provider: provider.id, error: error.name });
    redirect(withError("/onboarding", "Could not start the Google connection. Try again or enter your details."));
  }
  // Outside the try: `redirect()` throws a control-flow signal that must not be swallowed.
  redirect(consentUrl ?? "/connect-google");
}

/**
 * Confirm a Google import. The owner's reviewed form is validated like the
 * profile editor; the chosen location is re-checked against what the provider
 * says this owner can manage (the client-sent id is never proof of access).
 */
export async function importGoogleProfileAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const rawLocation = formData.get("gbpLocation");
  const resourceName =
    typeof rawLocation === "string" && isLocationResourceName(rawLocation)
      ? rawLocation
      : undefined;
  if (!resourceName) redirect("/connect-google");

  // Add mode (`mode=new`) creates another business and never touches the active one.
  const addMode = formData.get("mode") === "new";
  const reviewPath = `/connect-google?${addMode ? "add=1&" : ""}location=${encodeURIComponent(resourceName)}`;
  // One click ("Use this business", ADR 0031): the working copy is built straight from what
  // Google says, with no review form. The classic review form still posts its own fields.
  const oneClick = formData.get("oneClick") === "1";
  const parsed = oneClick ? null : profileSchema.safeParse(readProfileForm(formData));
  if (parsed && !parsed.success) redirectWithError(reviewPath, parsed.error);

  const provider = getGbpProvider();
  const workspace = await getWorkspace();
  if (!provider || !workspace) redirect("/onboarding");

  let matchedLocation: GbpLocation | null = null;
  let matchedPlaceId: string | null = null;
  let matchedVerification: "verified" | "unverified" | "unknown" = "unknown";
  try {
    const locations = await provider.listLocations({
      organizationId: workspace.organizationId,
    });
    const matched = locations.find(
      (location) => location.resourceName === resourceName
    );
    if (!matched) {
      redirect(
        withError(
          "/connect-google",
          "That business is not available on this Google account."
        )
      );
    }
    matchedLocation = matched;
    matchedPlaceId = matched.placeId;
    matchedVerification = matched.verification;
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    console.error("GBP import check failed", { provider: provider.id, error });
    redirect(withError("/connect-google", "Could not reach Google right now. Please try again."));
  }
  // Linking Google to a business the owner already has keeps what the owner typed and Google
  // does not hold (WhatsApp, email, category label, services); a new business starts clean.
  const googleFirst =
    oneClick && matchedLocation ? buildGoogleFirstProfile(matchedLocation) : null;
  const profile =
    googleFirst && !addMode && workspace.business
      ? mergeWithExistingBusiness(googleFirst, workspace.business)
      : googleFirst
        ? googleFirst
        : parsed?.success
          ? parsed.data
          : null;
  if (!profile) redirect(withError("/connect-google", "That business is not available on this Google account."));

  // The same listing must not end up under two workspaces, even if the
  // provider says this owner can reach it.
  const linkedElsewhere = await findLocationsLinkedElsewhere({
    organizationId: workspace.organizationId,
    provider: provider.id,
    resourceNames: [resourceName],
  });
  if (linkedElsewhere.has(resourceName)) {
    redirect(withError("/connect-google", "That business is already linked to another FoundNearBy account."));
  }

  // Already one of this workspace's businesses: say so (not "another account").
  const ownLinked = await findLocationsLinkedInOrganization({
    organizationId: workspace.organizationId,
    provider: provider.id,
    resourceNames: [resourceName],
  });
  const ownBusiness = ownLinked.get(resourceName);
  if (ownBusiness && (addMode || ownBusiness.businessId !== workspace.business?.id)) {
    redirect(
      withError(
        addMode ? "/connect-google?add=1" : "/connect-google",
        `That business is already added as ${ownBusiness.businessName}.`
      )
    );
  }
  if (addMode && remainingBusinessSlots(workspace) === 0) {
    redirect(withError("/tools/businesses", "You have reached the limit of businesses on this account."));
  }

  let businessId: string;
  try {
    ({ businessId } = await saveImportedProfile(workspace, profile, {
      mode: addMode ? "new-business" : "link-active",
      provider: provider.id,
      locationResourceName: resourceName,
      placeId: matchedPlaceId,
      verification: matchedVerification,
    }));
  } catch (error) {
    // Lost a race for the same listing: the database guard is the final word.
    if (error instanceof GbpBusinessLinkedToOtherListingError) {
      redirect(
        withError(
          "/connect-google?add=1",
          "This business is already linked to a different Google profile. Add this one as another business instead."
        )
      );
    }
    if (!(error instanceof GbpListingAlreadyLinkedError)) throw error;
    redirect(withError("/connect-google", "That business is already linked to another FoundNearBy account."));
  }
  emitProfileReady(businessId);
  await writeActiveBusinessCookie(businessId);
  // First scan: take the guard's baseline and sync services right away (best effort).
  try {
    await queueGbpCheck(businessId);
  } catch (error) {
    console.error("import: could not queue the first Google check", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }
  // First review check: store the reviews now so the owner sees how many wait for a reply, instead of
  // after the scheduler's next tick (never, on a machine with no scheduler). The sync itself is the normal
  // one: it drafts for new reviews and a few old ones a day, and an unverified listing is simply skipped.
  try {
    await queueReviewsSync(businessId);
  } catch (error) {
    console.error("import: could not queue the first review check", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }
  redirect("/dashboard");
}

/** Most locations one bulk import may take (matches the switcher cap). */
const BULK_IMPORT_MAX = 50;

/**
 * Add several Google locations at once, each as its own business (ADR 0024).
 *
 * The owner ticks locations on the picker, which lists what will be created.
 * The server re-reads the owner's Google locations (client ids are never proof
 * of access), re-validates every draft with the same `profileSchema` as the
 * review form, and only creates the COMPLETE ones. Listings with gaps stay on
 * the picker for the normal one-by-one review. The active business is never
 * changed, and the first-audit job runs only for a business that becomes the
 * active one, so N imports do not fire N audits against one quota.
 */
export async function importGoogleLocationsAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const requested = [
    ...new Set(
      formData
        .getAll("gbpLocation")
        .filter((value): value is string => typeof value === "string")
        .filter(isLocationResourceName)
    ),
  ].slice(0, BULK_IMPORT_MAX);
  if (requested.length === 0) {
    redirect(withError("/connect-google?add=1", "Tick at least one business to add."));
  }

  const provider = getGbpProvider();
  const workspace = await getWorkspace();
  if (!provider || !workspace) redirect("/onboarding");

  let selected: GbpLocation[];
  try {
    const locations = await provider.listLocations({
      organizationId: workspace.organizationId,
    });
    const wanted = new Set(requested);
    selected = locations.filter((location) => wanted.has(location.resourceName));
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    console.error("GBP bulk import check failed", { provider: provider.id, error: error.name });
    redirect(withError("/connect-google?add=1", "Could not reach Google right now. Please try again."));
  }

  const resourceNames = selected.map((location) => location.resourceName);
  const [ownLinked, linkedElsewhere] = await Promise.all([
    findLocationsLinkedInOrganization({
      organizationId: workspace.organizationId,
      provider: provider.id,
      resourceNames,
    }),
    findLocationsLinkedElsewhere({
      organizationId: workspace.organizationId,
      provider: provider.id,
      resourceNames,
    }),
  ]);

  const plan = planBulkImport({
    selected,
    ownLinked: new Set(ownLinked.keys()),
    linkedElsewhere,
    slots: remainingBusinessSlots(workspace),
  });
  const hadBusinesses = workspace.businesses.length > 0;
  const result = await importReadyLocations(workspace, provider.id, plan.ready);

  // The first business of an empty workspace becomes the active one and gets
  // its first audit; otherwise the owner keeps working on the same business.
  const first = result.created[0];
  if (first && !hadBusinesses) {
    emitProfileReady(first.businessId);
    await writeActiveBusinessCookie(first.businessId);
  }

  const skipped =
    plan.alreadyAdded + plan.linkedElsewhere + plan.overLimit + result.raced;
  const query = new URLSearchParams({
    added: String(result.created.length),
    details: String(plan.needsDetails.length),
    skipped: String(skipped),
  });
  redirect(`/tools/businesses?${query.toString()}`);
}

const switchBusinessSchema = z.string().trim().min(1).max(64);

/**
 * Switch the active business for this session (cookie). Id must belong to the
 * caller's organization — foreign ids bounce to the businesses list.
 */
export async function switchBusinessAction(formData: FormData): Promise<void> {
  await requireRole(BUSINESS_ROLES);
  const parsed = switchBusinessSchema.safeParse(formData.get("businessId"));
  if (!parsed.success) redirect("/businesses");

  const allowed = await assertBusinessInWorkspace(parsed.data);
  if (!allowed) redirect("/businesses");

  await writeActiveBusinessCookie(parsed.data);
  const next = formData.get("next");
  const dest =
    typeof next === "string" && next.startsWith("/") && !next.startsWith("//")
      ? next
      : "/dashboard";
  redirect(dest);
}

const newBusinessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .transform((value, ctx) => {
      const normalized = normalizePhone(value);
      if (!normalized) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a valid phone number, e.g. 98765 43210",
        });
        return z.NEVER;
      }
      return normalized;
    }),
  service: z.string().trim().min(2).max(80),
});

/**
 * Add another business under the same org (a leading competitor Businesses). Marks starter
 * complete when name, category, city, phone, and one service are provided.
 */
export async function createBusinessAction(formData: FormData): Promise<void> {
  const user = await requireRole(BUSINESS_ROLES);
  const workspace = await getWorkspace();
  if (!workspace) redirect("/onboarding");

  const parsed = newBusinessSchema.safeParse({
    name: formData.get("name"),
    category: formData.get("category"),
    city: formData.get("city"),
    phone: formData.get("phone"),
    service: formData.get("service"),
  });
  if (!parsed.success) {
    redirectWithError("/businesses/new", parsed.error);
  }

  const created = await prisma.business.create({
    data: {
      organizationId: workspace.organizationId,
      name: parsed.data.name,
      category: parsed.data.category,
      onboardingStatus: OnboardingStatus.STARTER_COMPLETE,
      locations: {
        create: {
          isPrimary: true,
          city: parsed.data.city,
          phone: parsed.data.phone,
        },
      },
      services: {
        create: [{ name: parsed.data.service, sortOrder: 0 }],
      },
    },
    select: { id: true },
  });

  void user;
  await writeActiveBusinessCookie(created.id);
  redirect("/dashboard");
}
