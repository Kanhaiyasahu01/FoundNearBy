import { redirect } from "next/navigation";
import { queueGbpCheck } from "@/server/actions/gbp-schedule";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { startGoogleImportAction } from "@/server/business/actions";
import { hasConnectedListing } from "@/server/business/connected";
import { signInDestination } from "@/server/business/sign-in-destination";
import { getGbpProvider } from "@/server/channels/gbp/factory";

/**
 * Where "Continue with Google" lands after sign-in (a leading competitor's one-click start, ADR 0031).
 *
 * Sign-in and the Business Profile consent stay TWO consents on purpose: merging them would show
 * Google's unverified-app warning on every sign-in and put the refresh token in the Auth.js
 * `Account` row in plaintext. Here they are only chained, so the owner does not click twice.
 *
 * - An owner whose business is not connected to Google (brand new, or created by hand) goes
 *   straight into the Business Profile consent. Tokens are stored encrypted by the existing
 *   connect flow.
 * - An owner with a connected listing goes to the dashboard, and a Google check is queued so the
 *   verification status and the working copy are fresh right after login.
 *
 * This runs only at sign-in, never on a page load, so a failed or cancelled consent returns to the
 * app (/onboarding, which sends a complete owner on to the dashboard) and can never loop.
 */
export async function GET() {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  const destination = signInDestination({
    providerOn: getGbpProvider() !== null,
    connectedListing: hasConnectedListing(workspace?.business?.location ?? null),
  });

  if (destination.to === "consent") {
    await startGoogleImportAction();
    redirect("/dashboard");
  }

  if (destination.checkGoogle && workspace?.business) {
    try {
      await queueGbpCheck(workspace.business.id);
    } catch (error) {
      // Never block sign-in on a background check.
      console.error("sign-in: could not queue the Google check", {
        error: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }
  redirect("/dashboard");
}
