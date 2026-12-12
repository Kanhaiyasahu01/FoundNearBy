import "server-only";

import { prisma } from "@/lib/prisma";
import { loadGbpTarget, readRemoteListing, resolveGbpRead } from "@/server/actions/gbp-target";
import { GbpError } from "@/server/channels/gbp/errors";
import { getSubject, upsertSubject, type SubjectRecord } from "@/server/local-intel";
import { deriveSetup, type DeriveFailure } from "@/server/local-intel-app/derive-setup";
import { LOCAL_INTEL_APP_REF, getLocalIntelRuntime } from "@/server/local-intel-app/runtime";

/** The outcome of setting a business up from its Google listing. */
export type AutoSetupResult =
  | { readonly ok: true; readonly created: boolean; readonly subject: SubjectRecord }
  | { readonly ok: false; readonly reason: "off" | "not_connected" | "google_unavailable" | DeriveFailure; readonly message: string };

/**
 * Sets a business up for Maps ranking with no input from the owner: the place ID, the map location, the language and the
 * country come from the connected Google listing (one read-only Google read), and the keywords from its category and city.
 * Without `force` an existing setup is left alone, so a later run never overwrites what is already there. Nothing is
 * guessed: a missing fact stops it and the result says which. It never spends money.
 */
export async function ensureSubjectFromGoogle(businessId: string, options: { force: boolean }): Promise<AutoSetupResult> {
  const runtime = getLocalIntelRuntime();
  if (runtime === null) return { ok: false, reason: "off", message: "Map ranking is not set up for this app." };

  if (!options.force) {
    const existing = await getSubject(prisma, LOCAL_INTEL_APP_REF, businessId);
    if (existing !== null) return { ok: true, created: false, subject: existing };
  }

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { category: true, locations: { where: { isPrimary: true }, take: 1, select: { city: true } } },
  });
  if (business === null) return { ok: false, reason: "not_connected", message: "That business was not found." };

  const target = await loadGbpTarget(businessId);
  if (target === null) return { ok: false, reason: "not_connected", message: "Connect your Google profile first." };
  const ready = await resolveGbpRead(target.organizationId, target.externalRef);
  if ("unavailable" in ready) return { ok: false, reason: "not_connected", message: "Connect your Google profile first." };

  let listing;
  try {
    listing = await readRemoteListing(ready, target.organizationId);
  } catch (error) {
    if (error instanceof GbpError) return { ok: false, reason: "google_unavailable", message: "Google could not be read just now. Try again shortly." };
    throw error;
  }
  if (listing === null) return { ok: false, reason: "google_unavailable", message: "The Google listing was not found." };

  const location = listing.location;
  const derived = deriveSetup({
    google: {
      placeId: location.placeId,
      latlng: location.latlng ?? null,
      languageCode: location.languageCode ?? null,
      regionCode: location.regionCode ?? null,
    },
    category: location.primaryCategory ?? business.category,
    city: location.address?.locality ?? business.locations[0]?.city ?? null,
    limits: runtime.limits,
  });
  if (!derived.ok) return derived;

  const subject = await upsertSubject(prisma, { appRef: LOCAL_INTEL_APP_REF, subjectRef: businessId, ...derived.value });
  return { ok: true, created: true, subject };
}
