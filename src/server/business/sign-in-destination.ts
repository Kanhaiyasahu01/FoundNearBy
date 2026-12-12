/** Where an owner goes right after signing in (the step behind "Continue with Google"). */
export type SignInDestination =
  | { to: "dashboard"; checkGoogle: boolean }
  | { to: "consent"; checkGoogle: false };

/**
 * Decide the step after sign-in (a leading competitor-style: Google permission is asked up front, not later).
 *
 * - No Google provider configured: dashboard, nothing to ask.
 * - A listing is already connected: dashboard, and a Google check is queued so the verification
 *   status and the working copy are fresh right after login.
 * - Anything else (a brand-new owner, or an owner whose business is not connected to Google):
 *   straight into the Google Business Profile permission screen.
 *
 * This runs only at sign-in, never on a page load, so a cancelled or failed consent returns the
 * owner to the app instead of looping. Pure.
 */
export function signInDestination(input: {
  providerOn: boolean;
  connectedListing: boolean;
}): SignInDestination {
  if (!input.providerOn) return { to: "dashboard", checkGoogle: false };
  if (input.connectedListing) return { to: "dashboard", checkGoogle: true };
  return { to: "consent", checkGoogle: false };
}
