import "server-only";

import { redirect } from "next/navigation";
import {
  getSessionUser,
  type SessionUser,
} from "@/server/auth/session";
import { hasRole, homePathForRole, type UserRole } from "@/server/auth/roles";

/** Require a signed-in user; otherwise send them to /login. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * Require a signed-in user holding one of `allowed` roles.
 * Signed-in users with the wrong role go to their own home, not a dead end.
 * Call this in every server action / data loader too — never rely on UI hiding.
 */
export async function requireRole(
  allowed: readonly UserRole[]
): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasRole(user.role, allowed)) redirect(homePathForRole(user.role));
  return user;
}
