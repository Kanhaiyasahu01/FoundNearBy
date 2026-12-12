import "server-only";

import {
  readListingVerificationGate,
  type ListingVerificationGate,
} from "@/server/channels/gbp/listing-verification";

/** Why Google features are paused, in the words an owner sees. */
export const VERIFY_FIRST_MESSAGE =
  "Verify your Google profile first. Until then FoundNearBy pauses everything that uses Google: posts, replies, photos, profile updates and performance. Your tools that do not need Google keep working.";

/** Whether FoundNearBy may use Google features for one listing. */
export type GoogleAccess = { allowed: true } | { allowed: false; reason: string };

/**
 * The one rule for an unverified listing (like Uberall and Birdeye: Google must verify it before a
 * tool works with it). Only the listing read and the verification check still run, because they
 * are how we notice that it became verified. Pure.
 */
export function accessFromGate(gate: Pick<ListingVerificationGate, "blocked">): GoogleAccess {
  return gate.blocked ? { allowed: false, reason: VERIFY_FIRST_MESSAGE } : { allowed: true };
}

/**
 * May FoundNearBy use Google features for this business? Call it at EVERY place that would use
 * Google for the business: background jobs, reads that feed a screen, AI drafting for Google
 * content, and server actions. A test backend and an unknown status are allowed (we never block
 * on a guess); only a listing Google reports as unverified is paused.
 */
export async function googleAccess(businessId: string): Promise<GoogleAccess> {
  return accessFromGate(await readListingVerificationGate(businessId));
}
