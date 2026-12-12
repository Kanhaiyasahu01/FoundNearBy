import "server-only";

import { cookies } from "next/headers";

/** Cookie holding the owner's selected business id within their org. */
export const ACTIVE_BUSINESS_COOKIE = "lp_active_business";

/**
 * Read the preferred active business id from the request cookie.
 * Authority still comes from org membership — this is preference only.
 */
export async function readActiveBusinessCookie(): Promise<string | null> {
  const value = (await cookies()).get(ACTIVE_BUSINESS_COOKIE)?.value?.trim();
  if (!value || value.length > 64) return null;
  return value;
}

/** Forget the selection (after the selected business was deleted). */
export async function clearActiveBusinessCookie(): Promise<void> {
  (await cookies()).set(ACTIVE_BUSINESS_COOKIE, "", { path: "/", maxAge: 0 });
}

/**
 * Persist the owner's business selection. HttpOnly so client JS cannot spoof
 * another tenant; server still re-checks membership on every load.
 */
export async function writeActiveBusinessCookie(
  businessId: string
): Promise<void> {
  (await cookies()).set(ACTIVE_BUSINESS_COOKIE, businessId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
