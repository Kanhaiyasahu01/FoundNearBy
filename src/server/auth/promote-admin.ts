import "server-only";

import { prisma } from "@/lib/prisma";
import { UserRole } from "@/server/auth/roles";

function adminEmails(): ReadonlySet<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

/**
 * Bootstrap: emails listed in ADMIN_EMAILS become ADMIN on sign-in.
 * Everyone else keeps whatever role is stored in the database — the env
 * var can only grant admin, never revoke or downgrade roles.
 */
export async function promoteAdminIfListed(user: {
  id?: string;
  email?: string | null;
  role?: UserRole;
}): Promise<void> {
  if (!user.id || !user.email || user.role === UserRole.ADMIN) return;
  if (!adminEmails().has(user.email.toLowerCase())) return;

  await prisma.user.update({
    where: { id: user.id },
    data: { role: UserRole.ADMIN },
  });
}
