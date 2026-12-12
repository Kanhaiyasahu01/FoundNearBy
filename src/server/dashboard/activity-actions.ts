"use server";

import { cookies } from "next/headers";
import { ACTIVITY_SEEN_COOKIE } from "@/server/dashboard/recent-actions";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";

/**
 * Mark Activity as read: stamp `lp_activity_seen_at` so the top-bar badge
 * clears until newer actions appear. Owner/agency only; no secrets in the cookie.
 */
export async function markActivitySeenAction(): Promise<void> {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const jar = await cookies();
  jar.set(ACTIVITY_SEEN_COOKIE, new Date().toISOString(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    // Long-lived: badge only cares about “newer than this visit”.
    maxAge: 60 * 60 * 24 * 365,
  });
}
