import type { ListingVerificationGate } from "@/server/channels/gbp/listing-verification";
import type { GbpVerificationState, GbpVerificationStateKind } from "@/server/channels/gbp/types";

/** Where an owner finishes verifying a Google listing. */
export const GOOGLE_VERIFY_URL = "https://business.google.com/locations";
/** Google's help centre, for a listing only Google Support can restore. */
export const GOOGLE_SUPPORT_URL = "https://support.google.com/business";

/** The cue shown in the profile card and the verify screen until the listing is verified. */
export type VerifyCue = {
  /** Short chip text. */
  label: string;
  /** Heading of the verify card. */
  heading: string;
  href: string;
  /** `red`: the owner should act; `amber`: Google is working on it. */
  tone: "red" | "amber";
  /** One plain sentence on what to do now. */
  advice: string;
  /** Text of the main button. */
  action: string;
};

const CUES: Record<Exclude<GbpVerificationStateKind, "verified">, VerifyCue> = {
  needs_verification: {
    heading: "Step 1: verify your Google Business",
    label: "Not verified, verify now",
    href: GOOGLE_VERIFY_URL,
    tone: "red",
    advice:
      "Google has to verify your business before FoundNearBy can use Google features. Start verification on Google, then come back and tap Check again.",
    action: "Verify on Google",
  },
  verification_pending: {
    heading: "Step 1: finish verifying your Google Business",
    label: "Verification started, enter your code",
    href: GOOGLE_VERIFY_URL,
    tone: "red",
    advice:
      "You started verification. Enter the code Google sent (call, text, email or postcard) on Google, then tap Check again.",
    action: "Enter your code on Google",
  },
  under_review: {
    heading: "Google is reviewing your profile",
    label: "Google is reviewing your profile",
    href: GOOGLE_VERIFY_URL,
    tone: "amber",
    advice:
      "Google is reviewing your profile. There is nothing to do but wait. Tap Check again later; we unlock everything as soon as it passes.",
    action: "Open Google Business Profile",
  },
  duplicate: {
    heading: "This profile duplicates another one",
    label: "Duplicate profile, resolve ownership",
    href: GOOGLE_VERIFY_URL,
    tone: "red",
    advice:
      "Google says this profile duplicates another one in good standing. Resolve ownership on Google, then tap Check again.",
    action: "Resolve on Google",
  },
  suspended: {
    heading: "Google has suspended this profile",
    label: "Profile suspended",
    href: GOOGLE_SUPPORT_URL,
    tone: "red",
    advice:
      "Google has suspended this profile for breaking its guidelines. Only Google Support can restore it, so verifying will not help.",
    action: "Contact Google Support",
  },
  disabled: {
    heading: "Google has disabled this profile",
    label: "Profile disabled",
    href: GOOGLE_SUPPORT_URL,
    tone: "red",
    advice:
      "Google has disabled this profile. Only Google Support can restore it, so verifying will not help.",
    action: "Contact Google Support",
  },
  // Google said "not verified" but gave no reason (or we could not read the reason): the safe,
  // common case is that verification has to be started.
  unknown: {
    heading: "Step 1: verify your Google Business",
    label: "Not verified, verify now",
    href: GOOGLE_VERIFY_URL,
    tone: "red",
    advice:
      "Google has to verify your business before FoundNearBy can use Google features. Start verification on Google, then come back and tap Check again.",
    action: "Verify on Google",
  },
};

/**
 * The cue to show for a listing, or null. It shows whenever Google reports the connected listing
 * as not in good standing (`gate.blocked`), on every visit, until it is. `state` is the precise
 * reason read live from Google; without it the common "needs verification" wording is used. A
 * verified, unknown-status or test-backend listing shows nothing: we never claim "not verified"
 * without Google saying so. Pure.
 */
export function verifyCue(
  gate: Pick<ListingVerificationGate, "blocked">,
  state?: Pick<GbpVerificationState, "kind"> | null
): VerifyCue | null {
  if (!gate.blocked) return null;
  const kind = state?.kind ?? "unknown";
  // The gate says "not verified" while the live read says verified: the cached status is stale.
  if (kind === "verified") return null;
  return CUES[kind];
}
