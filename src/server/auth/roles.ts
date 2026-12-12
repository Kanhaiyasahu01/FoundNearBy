import { UserRole } from "@/generated/prisma/enums";

export { UserRole };

/** Human-readable labels for platform roles shown in the UI. */
export const ROLE_LABELS: Record<UserRole, string> = {
  OWNER: "Business owner",
  AGENCY: "Agency partner",
  ADMIN: "Administrator",
};

/**
 * Narrow an untrusted value to a UserRole. Unknown/missing values fall back
 * to the least-privileged role so a bad session can never grant access — and
 * can never produce a redirect loop between role-guarded routes.
 */
export function parseRole(value: unknown): UserRole {
  return Object.values(UserRole).find((role) => role === value) ?? UserRole.OWNER;
}

/** Where a signed-in user lands by default. */
export function homePathForRole(role: UserRole): string {
  return role === UserRole.ADMIN ? "/admin" : "/dashboard";
}

/** True when `role` is one of the roles permitted for this guard. */
export function hasRole(role: UserRole, allowed: readonly UserRole[]): boolean {
  return allowed.includes(role);
}
