import { Suspense } from "react";
import { NavLinks } from "@/components/app/nav-links";
import { navItemsForRole, type NavItem } from "@/components/app/nav-items";
import {
  countAwaitingApproval,
  countAwaitingReviewReplies,
  countUnreviewedAgentActivity,
} from "@/server/actions/store";
import { getSessionUser } from "@/server/auth/session";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";

type AppNavProps = {
  placement: "sidebar" | "bottom";
};

/**
 * Role-aware navigation. It reads the same cached session as the account menu
 * and the page, so rendering sidebar + bottom costs no extra DB lookup for the
 * user. Automation / Reviews badges are a nested Suspense leaf (indexed counts).
 */
export async function AppNav({ placement }: AppNavProps) {
  const user = await getSessionUser();
  if (!user) return null;

  const items = navItemsForRole(user.role);
  return (
    <Suspense fallback={<NavLinks items={items} placement={placement} />}>
      <AppNavWithBadges items={items} placement={placement} role={user.role} />
    </Suspense>
  );
}

/** Loads the Agent activity badge count without blocking chrome icons. */
async function AppNavWithBadges({
  items,
  placement,
  role,
}: {
  items: readonly NavItem[];
  placement: "sidebar" | "bottom";
  role: UserRole;
}) {
  const badges: Record<string, number> = {};
  if (role === UserRole.OWNER || role === UserRole.AGENCY) {
    const businessId = (await getWorkspace())?.business?.id;
    if (businessId) {
      // Parallel badge counts: agent activity on Automation; review replies waiting on Reviews;
      // every OTHER approval (posts, photos, profile changes) on Tools, so nothing is counted twice.
      const [agentActivity, waiting, reviewReplies] = await Promise.all([
        countUnreviewedAgentActivity(businessId),
        countAwaitingApproval(businessId),
        countAwaitingReviewReplies(businessId),
      ]);
      if (agentActivity > 0) badges["/automation"] = agentActivity;
      if (reviewReplies > 0) badges["/reviews"] = reviewReplies;
      if (waiting - reviewReplies > 0) badges["/tools"] = waiting - reviewReplies;
    }
  }
  return <NavLinks items={items} placement={placement} badges={badges} />;
}

/** Same footprint as the real tab bar so content does not jump when it streams in. */
export function BottomNavPlaceholder() {
  return (
    <div
      aria-hidden
      className="fixed inset-x-0 bottom-0 z-40 h-[calc(4rem+env(safe-area-inset-bottom))] border-t border-line bg-card/95 md:hidden"
    />
  );
}

/** Desktop sidebar gap while the real sidebar streams in (expanded width). */
export function SidebarPlaceholder() {
  return (
    <div
      aria-hidden
      className="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar md:block"
    />
  );
}
