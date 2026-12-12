import { UserRole } from "@/server/auth/roles";

/** Icon keys resolved to real icons inside the client leaf (components cannot cross the server/client boundary). */
export type NavIconName = "home" | "tools" | "automation" | "reviews" | "account" | "admin";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIconName;
};

/**
 * Owner tabs: Home · Automation · Tools · Reviews · Account (ADR 0035, which brings Reviews back
 * as a tab after ADR 0034). Tools sits in the exact centre of the five. Home is what needs you
 * this week; Tools is everything the owner runs on demand, with the growth tools first;
 * Reviews is the one tool used often enough to deserve its own tab.
 */
const OWNER_ITEMS: readonly NavItem[] = [
  { href: "/dashboard", label: "Home", icon: "home" },
  { href: "/automation", label: "Automation", icon: "automation" },
  { href: "/tools", label: "Tools", icon: "tools" },
  { href: "/reviews", label: "Reviews", icon: "reviews" },
  { href: "/account", label: "Account", icon: "account" },
];

const ADMIN_ITEMS: readonly NavItem[] = [
  { href: "/admin", label: "Overview", icon: "admin" },
  { href: "/account", label: "Account", icon: "account" },
];

/**
 * Tabs for each role. Every entry must be a real route that the role may open
 * (a tab that bounces through a role guard would feel broken on a phone).
 * Adding a tab = one entry here plus its route; keep it to 5 or fewer.
 */
export function navItemsForRole(role: UserRole): readonly NavItem[] {
  return role === UserRole.ADMIN ? ADMIN_ITEMS : OWNER_ITEMS;
}

/**
 * True when the Tools tab should look active: the hub, every tool under `/tools/*` and the
 * visibility audit report. The Reviews page has its own tab again (ADR 0035).
 */
export function isToolsTabPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return ["/tools", "/audit"].some((root) => pathname === root || pathname.startsWith(`${root}/`));
}
