/**
 * "Disconnect and start over" is a test and demo tool: it permanently deletes a business's
 * FoundNearBy data so the Google import can be run again from the very beginning. Pure rules for
 * who may use it and how it is confirmed; the server action re-checks both, so hiding the button
 * is never the only protection.
 */

/** What the owner types to confirm. */
export const RESET_CONFIRM_WORD = "RESET";

/** The confirmation matches (case and surrounding spaces do not matter). */
export function isResetConfirmed(typed: unknown): boolean {
  return typeof typed === "string" && typed.trim().toUpperCase() === RESET_CONFIRM_WORD;
}

type ResetEnv = {
  NODE_ENV?: string;
  /** Comma-separated sign-in emails allowed to use the tool in production. Empty or unset: nobody. */
  DEV_RESET_EMAILS?: string;
};

/**
 * Who may reset:
 * - everyone signed in while the app is NOT in production (local dev, tests, demos), and
 * - in production only the emails listed in `DEV_RESET_EMAILS`, nobody when it is unset.
 */
export function canResetBusiness(email: string | null | undefined, env: ResetEnv = process.env): boolean {
  if (env.NODE_ENV !== "production") return true;
  if (!email) return false;
  const allowed = (env.DEV_RESET_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}
