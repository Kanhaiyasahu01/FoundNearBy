import "server-only";

import { connection } from "next/server";
import { cache } from "react";
import { auth } from "@/auth";
import type { UserRole } from "@/server/auth/roles";

export type SessionUser = {
  id: string;
  role: UserRole;
  name?: string | null;
  email?: string | null;
  image?: string | null;
};

/**
 * Auth.js uses crypto during session handling. With Cache Components,
 * that is non-deterministic during prerender — await connection() first
 * so this runs only for a real request (inside a Suspense boundary).
 *
 * Wrapped in React `cache()` so the header, page guard and account menu
 * share ONE session lookup per request. Database sessions cost a DB
 * round-trip each time `auth()` runs.
 */
export const getSessionUser = cache(
  async (): Promise<SessionUser | null> => {
    await connection();
    const session = await auth();
    return session?.user ?? null;
  }
);

/** True when both Google OAuth env vars are set so the login button can show. */
export function isGoogleAuthEnabled(): boolean {
  return (
    Boolean(process.env.AUTH_GOOGLE_ID) &&
    Boolean(process.env.AUTH_GOOGLE_SECRET)
  );
}
