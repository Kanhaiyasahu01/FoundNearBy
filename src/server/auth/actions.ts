"use server";

import { signIn, signOut } from "@/auth";
import { isGoogleAuthEnabled } from "@/server/auth/session";

/**
 * Start the Google OAuth flow. It lands on /api/gbp/start, which sends a brand-new owner straight
 * into the Business Profile consent (one click, two Google screens) and everyone else to
 * /dashboard, which routes by role (admins -> /admin).
 */
export async function signInWithGoogle() {
  if (!isGoogleAuthEnabled()) {
    throw new Error("Google sign-in is not configured");
  }

  await signIn("google", { redirectTo: "/api/gbp/start" });
}

/** End the Auth.js session and return the user to the marketing home page. */
export async function signOutAction() {
  await signOut({ redirectTo: "/" });
}
