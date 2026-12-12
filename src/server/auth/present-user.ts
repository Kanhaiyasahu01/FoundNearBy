import type { SessionUser } from "@/server/auth/session";

type UserPresentation = {
  displayName: string;
  firstName: string;
};

/** Human-friendly name pieces for UI. Falls back to the email local-part. */
export function presentUser(
  user: Pick<SessionUser, "name" | "email">
): UserPresentation {
  const fromEmail = user.email?.split("@")[0] ?? "";
  const displayName = user.name?.trim() || fromEmail || "Account";
  const firstName = displayName.split(/[\s._-]+/).find(Boolean) ?? displayName;

  return { displayName, firstName };
}
