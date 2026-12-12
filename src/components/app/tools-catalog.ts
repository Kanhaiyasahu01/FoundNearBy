/**
 * FoundNearBy product features for the Tools tab (ADR 0034). Home no longer lists them: Home is
 * what needs the owner today, Tools is everything they run on demand, with the growth tools first.
 * The checks and helpers (visibility audit, Soon items) live in `utility-tools-catalog.ts` and
 * show below these on the same page.
 */

export type ToolsCapabilityFlags = {
  posts: boolean;
  media: boolean;
  /** True when a GBP provider is configured (connect / listing tools make sense). */
  gbpConfigured: boolean;
  /** The website test tool is on (everywhere except production; see `website/tool-policy.ts`). */
  websiteTool: boolean;
  /** Maps ranking (Local Intelligence) has a data provider configured. Absent or false hides its tile. */
  mapsRanking?: boolean;
};

export type ToolFeatureIcon =
  | "reviews"
  | "posts"
  | "calendar"
  | "reports"
  | "score"
  | "changes"
  | "media"
  | "actions"
  | "ready"
  | "pilot"
  | "reviewsAsk"
  | "enquiries"
  | "connect"
  | "business"
  | "templates"
  | "businesses"
  | "websiteBuilder"
  | "mapsRanking";

export type ToolFeatureGroup = "grow" | "agent" | "insights" | "workspace";

/** Which live count (waiting for the owner) a tile carries as a badge. */
export type ToolBadgeKey = "reviews" | "actions";

export type ToolFeature = {
  id: string;
  /** Route of the tool. */
  href: string;
  title: string;
  detail: string;
  icon: ToolFeatureIcon;
  group: ToolFeatureGroup;
  /** Hide when the matching capability flag is false. */
  requires?: keyof ToolsCapabilityFlags;
  /** The count shown on the tile (replies or changes waiting for the owner). */
  badge?: ToolBadgeKey;
  /** A premium feature: the tile carries a small "Premium" chip. */
  premium?: boolean;
};

const FEATURES: readonly ToolFeature[] = [
  {
    id: "reviews",
    href: "/reviews",
    title: "Reviews",
    detail: "Reply to your customers",
    icon: "reviews",
    group: "grow",
    badge: "reviews",
  },
  {
    // Premium and always near the top: where the business shows up on Google Maps, and who beats it.
    id: "mapsRanking",
    href: "/tools/maps",
    title: "Maps ranking",
    detail: "Where you rank on Google Maps",
    icon: "mapsRanking",
    group: "grow",
    requires: "mapsRanking",
    premium: true,
  },
  {
    id: "posts",
    href: "/tools/posts",
    title: "Posts",
    detail: "Draft or schedule a Google update",
    icon: "posts",
    group: "grow",
    requires: "posts",
  },
  {
    id: "media",
    href: "/tools/photos",
    title: "Photos",
    detail: "Add photos to your Google profile",
    icon: "media",
    group: "grow",
    requires: "media",
  },
  {
    id: "reviewsAsk",
    href: "/tools/reviews",
    title: "Ask for reviews",
    detail: "Share your review link or QR",
    icon: "reviewsAsk",
    group: "grow",
  },
  {
    id: "calendar",
    href: "/tools/calendar",
    title: "Content calendar",
    detail: "Scheduled and recurring posts",
    icon: "calendar",
    group: "grow",
    requires: "posts",
  },
  {
    id: "enquiries",
    href: "/tools/enquiries",
    title: "Enquiries",
    detail: "Public page, WhatsApp, inbox",
    icon: "enquiries",
    group: "grow",
  },
  {
    id: "site",
    href: "/tools/site",
    title: "My website",
    detail: "Pick a template, AI writes it",
    icon: "websiteBuilder",
    group: "grow",
  },
  {
    id: "ready",
    href: "/tools/ready",
    title: "Ready for your OK",
    detail: "What FoundNearBy prepared for you",
    icon: "ready",
    group: "agent",
    badge: "actions",
  },
  {
    id: "actions",
    href: "/tools/actions",
    title: "All actions",
    detail: "History, retry, or dismiss work",
    icon: "actions",
    group: "agent",
  },
  {
    id: "pilot",
    href: "/tools/pilot",
    title: "Pilot & autopilot",
    detail: "Daily checks and policy toggles",
    icon: "pilot",
    group: "agent",
  },
  {
    // A test tool: in production FoundNearBy suggests the website by itself, so this is hidden there.
    id: "websiteBuilder",
    href: "/tools/website",
    title: "Website builder (test)",
    detail: "Build a website now, again and again",
    icon: "websiteBuilder",
    group: "agent",
    requires: "websiteTool",
  },
  {
    id: "score",
    href: "/tools/score",
    title: "Visibility score",
    detail: "Every fix and what already passes",
    icon: "score",
    group: "insights",
  },
  {
    id: "reports",
    href: "/tools/reports",
    title: "Reports",
    detail: "What we did, weekly update, monthly report",
    icon: "reports",
    group: "insights",
  },
  {
    id: "changes",
    href: "/tools/changes",
    title: "Changes on Google",
    detail: "Edits made outside FoundNearBy",
    icon: "changes",
    group: "insights",
  },
  {
    id: "business",
    href: "/tools/business",
    title: "Business profile",
    detail: "Name, hours, services, contact",
    icon: "business",
    group: "workspace",
  },
  {
    id: "businesses",
    href: "/tools/businesses",
    title: "Your businesses",
    detail: "Switch or add a business",
    icon: "businesses",
    group: "workspace",
  },
  {
    id: "templates",
    href: "/tools/templates",
    title: "Reply templates",
    detail: "Saved review replies",
    icon: "templates",
    group: "workspace",
  },
  {
    id: "connect",
    href: "/tools/connect",
    title: "Connect Google",
    detail: "Link your Google profile",
    icon: "connect",
    group: "workspace",
    requires: "gbpConfigured",
  },
];

export const TOOL_GROUP_LABEL: Record<ToolFeatureGroup, string> = {
  grow: "Grow your business",
  agent: "Agent work",
  insights: "Analytics",
  workspace: "Your workspace",
};

/**
 * Features visible for the current GBP capabilities (honest Soon elsewhere).
 */
export function visibleToolFeatures(
  caps: ToolsCapabilityFlags
): readonly ToolFeature[] {
  return FEATURES.filter((f) => {
    if (!f.requires) return true;
    return caps[f.requires];
  });
}

/**
 * Group visible features in display order: growth first, because that is what makes money.
 */
export function groupedToolFeatures(
  caps: ToolsCapabilityFlags
): readonly {
  group: ToolFeatureGroup;
  label: string;
  items: readonly ToolFeature[];
}[] {
  const visible = visibleToolFeatures(caps);
  const order: ToolFeatureGroup[] = ["grow", "agent", "insights", "workspace"];
  return order
    .map((group) => ({
      group,
      label: TOOL_GROUP_LABEL[group],
      items: visible.filter((f) => f.group === group),
    }))
    .filter((g) => g.items.length > 0);
}
