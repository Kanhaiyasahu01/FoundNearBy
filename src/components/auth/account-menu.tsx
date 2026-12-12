import { UserMenu } from "@/components/auth/user-menu";
import { presentUser } from "@/server/auth/present-user";
import { ROLE_LABELS, homePathForRole } from "@/server/auth/roles";
import { getSessionUser } from "@/server/auth/session";

/** Signed-in account menu. Renders nothing for guests. */
export async function AccountMenu() {
  const user = await getSessionUser();
  if (!user) return null;

  const { displayName, firstName } = presentUser(user);

  return (
    <UserMenu
      displayName={displayName}
      firstName={firstName}
      email={user.email ?? null}
      roleLabel={ROLE_LABELS[user.role]}
      homeHref={homePathForRole(user.role)}
    />
  );
}
