import "server-only";

import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { GbpError } from "@/server/channels/gbp/errors";
import { getGbpProvider } from "@/server/channels/gbp/factory";

/** Same-site path with a short, fixed message; never echoes provider text into the URL. */
function failure(message: string): string {
  return `/onboarding?error=${encodeURIComponent(message)}`;
}

/**
 * Finish the consent redirect for the signed-in owner and return the same-site
 * path to send them to. Authorization comes from the server session and the
 * encrypted pending cookie, never from query parameters: the provider checks
 * `state`, PKCE and that the flow was started for THIS organization before any
 * code is exchanged. Every failure maps to a fixed message and falls back to
 * onboarding, where manual entry never depends on Google.
 */
export async function completeGbpOAuthCallback(input: {
  params: URLSearchParams;
  pending: string | undefined;
}): Promise<string> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);

  const provider = getGbpProvider();
  const workspace = await getWorkspace();
  if (!provider || !workspace) {
    return failure("Importing from Google is not available right now. Enter your details instead.");
  }

  try {
    await provider.completeConnect(
      { organizationId: workspace.organizationId },
      input
    );
  } catch (error) {
    if (!(error instanceof GbpError)) throw error;
    // Log the class only: messages stay free of codes, tokens and secrets.
    console.error("GBP connect callback failed", {
      provider: provider.id,
      error: error.name,
    });
    return failure("We could not finish connecting Google. Try again or enter your details.");
  }

  return "/connect-google";
}
