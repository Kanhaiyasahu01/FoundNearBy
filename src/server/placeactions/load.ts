import "server-only";

import { logExpectedFailure } from "@/lib/safe-log";
import { loadGbpTarget, resolveGbpRead } from "@/server/actions/gbp-target";
import { GbpError } from "@/server/channels/gbp/errors";
import { googleAccess } from "@/server/channels/gbp/google-access";
import type { GbpPlaceActionLink } from "@/server/channels/gbp/types";
import { buildPlaceActionOptions, type PlaceActionOption } from "@/server/placeactions/model";

/** What the Business page's links card shows. */
export type PlaceActionsView =
  /** No Google listing linked, or this Google connection has no Place Actions: show nothing. */
  | { status: "hidden" }
  | { status: "unverified" }
  | { status: "failed"; message: string }
  | {
      status: "ok";
      /** Link types Google offers this listing right now, each with the links already there. */
      options: readonly PlaceActionOption[];
      /** Links of a type Google no longer offers, kept visible. */
      other: readonly GbpPlaceActionLink[];
    };

/**
 * The booking and ordering link types Google offers the listing, and the links already on it, read live
 * from Google (never stored). Soft-fails as a return value. Most listings are offered few or no types, so
 * an empty `options` is normal and the card says so plainly.
 */
export async function loadPlaceActions(businessId: string): Promise<PlaceActionsView> {
  const target = await loadGbpTarget(businessId);
  if (!target) return { status: "hidden" };
  if (!(await googleAccess(businessId)).allowed) return { status: "unverified" };

  const ready = await resolveGbpRead(target.organizationId, target.externalRef);
  if ("unavailable" in ready) return { status: "hidden" };
  if (ready.provider.capabilities().placeActions !== "supported") return { status: "hidden" };

  const owner = { organizationId: target.organizationId };
  try {
    const [offered, links] = await Promise.all([
      ready.provider.listPlaceActionTypes(owner, ready.resourceName),
      ready.provider.listPlaceActionLinks(owner, ready.resourceName),
    ]);
    return { status: "ok", ...buildPlaceActionOptions(offered, links) };
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    logExpectedFailure("gbp place actions read failed", error);
    return { status: "failed", message: "Could not reach Google right now. Try again in a moment." };
  }
}
