import type { BusinessSnapshot, Workspace } from "@/server/business/access";
import { hasConnectedListing } from "@/server/business/connected";

/**
 * Manual-entry wizard steps in order: name + city, then what you do, then how
 * to reach you. Derived from saved data, so resume needs no extra state.
 */
export const ONBOARDING_STEPS = ["basics", "offer", "contact"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** True once every REQUIRED fact exists — the only gate into the product. */
export function isStarterComplete(business: BusinessSnapshot | null): boolean {
  if (
    business === null ||
    business.onboardingStatus !== "STARTER_COMPLETE" ||
    business.location === null
  ) {
    return false;
  }
  // A listing connected to Google needs nothing typed by hand (ADR 0031): Google already holds
  // the facts, and a listing with no phone or no services must not trap its owner in onboarding.
  if (hasConnectedListing(business.location)) return true;
  return business.services.length > 0 && Boolean(business.location.phone || business.location.whatsapp);
}

/**
 * First step whose required data is missing. Saving a step only ever fills
 * data, so the owner can close the tab at any point and land on the right step.
 * An empty category is how step 1 leaves a DRAFT business before step 2.
 */
export function firstIncompleteStep(
  workspace: Workspace | null
): OnboardingStep {
  const business = workspace?.business ?? null;
  if (!business || !business.location) return "basics";
  if (!business.category || business.services.length === 0) return "offer";
  return "contact";
}

/**
 * Honour `?step=` only for going BACK to an earlier step to edit it. A step
 * ahead of the owner's progress (or junk) falls back to the real next step, so
 * the URL can never skip required questions.
 */
export function resolveRequestedStep(
  requested: string | undefined,
  current: OnboardingStep
): OnboardingStep {
  const requestedIndex = ONBOARDING_STEPS.findIndex((step) => step === requested);
  if (requestedIndex === -1) return current;
  const currentIndex = ONBOARDING_STEPS.indexOf(current);
  return requestedIndex <= currentIndex ? ONBOARDING_STEPS[requestedIndex] : current;
}

/** Whether the wizard should be skipped entirely (nothing left to ask). */
export function needsOnboarding(workspace: Workspace | null): boolean {
  return !isStarterComplete(workspace?.business ?? null);
}

/**
 * True when the owner has not started either path yet, so the "Import from
 * Google or enter details" fork should be shown instead of a wizard step.
 */
export function isFreshStart(workspace: Workspace | null): boolean {
  return !workspace?.business;
}
