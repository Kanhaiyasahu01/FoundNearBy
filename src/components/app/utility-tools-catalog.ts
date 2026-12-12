/**
 * Utility shelf for the Tools tab (phone tray, desktop sidebar, `/tools` hub).
 * These are diagnostic / helper tools — not the FoundNearBy product features
 * that live on Home. Unbuilt tools stay `soon` (visible, not clickable).
 */

export type UtilityToolStatus = "live" | "soon";

export type UtilityToolGroup = "check" | "ideas";

export type UtilityToolIcon =
  | "nap"
  | "website"
  | "directories"
  | "competitors"
  | "keywords"
  | "visibility";

export type UtilityTool = {
  id: string;
  title: string;
  detail: string;
  icon: UtilityToolIcon;
  group: UtilityToolGroup;
  status: UtilityToolStatus;
  /** Live tools only; Soon tiles have no href so they cannot fake a destination. */
  href: string | null;
};

const UTILITIES: readonly UtilityTool[] = [
  {
    id: "visibility",
    title: "Visibility audit",
    detail: "Free profile score and gaps",
    icon: "visibility",
    group: "check",
    status: "live",
    href: "/tools/audit",
  },
  {
    id: "nap",
    title: "NAP consistency",
    detail: "Name, address, phone across the web",
    icon: "nap",
    group: "check",
    status: "soon",
    href: null,
  },
  {
    id: "website",
    title: "Website scan",
    detail: "Basics and speed for your site",
    icon: "website",
    group: "check",
    status: "soon",
    href: null,
  },
  {
    id: "directories",
    title: "Directory presence",
    detail: "Justdial and other directories",
    icon: "directories",
    group: "check",
    status: "soon",
    href: null,
  },
  {
    id: "competitors",
    title: "Competitor scan",
    detail: "Who beats you on the map",
    icon: "competitors",
    group: "check",
    status: "live",
    href: "/tools/maps#competitors",
  },
  {
    id: "keywords",
    title: "Local keywords",
    detail: "Ideas from your profile and city",
    icon: "keywords",
    group: "ideas",
    status: "soon",
    href: null,
  },
];

export const UTILITY_GROUP_LABEL: Record<UtilityToolGroup, string> = {
  check: "Check",
  ideas: "Ideas",
};

/**
 * All utility tools in catalog order (live and Soon).
 */
export function listUtilityTools(): readonly UtilityTool[] {
  return UTILITIES;
}

/**
 * Utility tools grouped for the tray, sidebar, and hub.
 */
export function groupedUtilityTools(): readonly {
  group: UtilityToolGroup;
  label: string;
  items: readonly UtilityTool[];
}[] {
  const order: UtilityToolGroup[] = ["check", "ideas"];
  return order
    .map((group) => ({
      group,
      label: UTILITY_GROUP_LABEL[group],
      items: UTILITIES.filter((t) => t.group === group),
    }))
    .filter((g) => g.items.length > 0);
}

/**
 * True when the path belongs to the utility shelf (hub, audit, or future `/tools/u/*`).
 * Product feature outlets like `/tools/actions` stay false so Home deep links
 * do not light the Tools tab.
 */
export function isUtilityToolsPath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === "/tools") return true;
  if (pathname === "/tools/audit" || pathname.startsWith("/tools/audit/")) {
    return true;
  }
  if (pathname === "/tools/u" || pathname.startsWith("/tools/u/")) {
    return true;
  }
  return false;
}
