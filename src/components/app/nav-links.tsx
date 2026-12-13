"use client";

import {
  BotIcon,
  HomeIcon,
  ShieldCheckIcon,
  StarIcon,
  UserRoundIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import {
  isToolsTabPath,
  type NavIconName,
  type NavItem,
} from "@/components/app/nav-items";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

const ICONS: Record<NavIconName, typeof HomeIcon> = {
  home: HomeIcon,
  tools: WrenchIcon,
  automation: BotIcon,
  reviews: StarIcon,
  account: UserRoundIcon,
  admin: ShieldCheckIcon,
};

type BadgeMap = Readonly<Record<string, number>>;

type NavLinksProps = {
  items: readonly NavItem[];
  placement: "sidebar" | "bottom";
  /** Optional counts keyed by href (e.g. `/automation` → unreviewed agent activity). */
  badges?: BadgeMap;
};

type NavListProps = {
  items: readonly NavItem[];
  /** `null` while the pathname is unknown (prerender of a dynamic route). */
  pathname: string | null;
  badges?: BadgeMap;
};

/**
 * Active state for a primary tab. Tools also covers the audit report, which is reached from it
 * (see `isToolsTabPath`); Reviews is its own tab.
 */
function isNavActive(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  if (href === "/tools") return isToolsTabPath(pathname);
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Cap badge display so a large inbox does not blow the tab layout. */
function formatBadge(count: number | undefined): string | null {
  if (!count || count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

/**
 * Client nav leaf.
 * - `bottom` — phone tab bar (every tab is a real route, including Tools → hub)
 * - `sidebar` — shadcn Sidebar with `collapsible="icon"`
 */
export function NavLinks({ items, placement, badges }: NavLinksProps) {
  if (placement === "bottom") {
    return <BottomTabBar items={items} badges={badges} />;
  }

  return <DesktopSidebar items={items} badges={badges} />;
}

/** Reads the live pathname; the only client-side route dependency in the nav. */
function LivePathname({
  render,
}: {
  render: (pathname: string) => ReactNode;
}) {
  return render(usePathname());
}

function BottomTabBar({
  items,
  badges,
}: {
  items: readonly NavItem[];
  badges?: BadgeMap;
}) {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <Suspense
        fallback={<TabList items={items} pathname={null} badges={badges} />}
      >
        <LivePathname
          render={(pathname) => (
            <TabList items={items} pathname={pathname} badges={badges} />
          )}
        />
      </Suspense>
    </nav>
  );
}

function TabList({ items, pathname, badges }: NavListProps) {
  return (
    <ul
      className="mx-auto grid max-w-md"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const active = isNavActive(pathname, item.href);
        const Icon = ICONS[item.icon];
        const badge = formatBadge(badges?.[item.href]);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              aria-label={
                badge ? `${item.label}, ${badge} to review` : item.label
              }
              className="group flex min-h-16 flex-col items-center justify-center gap-1 px-1 pt-1.5 pb-1"
            >
              <span
                className={cn(
                  "relative flex h-8 w-14 items-center justify-center rounded-full transition group-active:scale-95",
                  active ? "bg-lime text-accent-ink" : "text-brand-muted"
                )}
              >
                <Icon
                  className="size-[22px]"
                  strokeWidth={active ? 2.4 : 1.8}
                />
                {badge ? (
                  <span className="absolute -top-0.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-bold text-lime">
                    {badge}
                  </span>
                ) : null}
              </span>
              <span
                className={cn(
                  "text-[11px] leading-none font-semibold",
                  active ? "text-ink" : "text-brand-muted"
                )}
              >
                {item.label}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function DesktopSidebar({
  items,
  badges,
}: {
  items: readonly NavItem[];
  badges?: BadgeMap;
}) {
  return (
    // No mobile Sheet: phones use the bottom tabs, and a viewport-dependent
    // markup swap here breaks hydration of this late-streaming boundary.
    <Sidebar collapsible="icon" mobileSheet={false}>
      <SidebarHeader className="h-16 justify-center border-b border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={<Link href="/" />}
              tooltip="FoundNearBy"
              className="font-display text-base font-semibold tracking-tight"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-semibold text-lime">
                FN
              </span>
              <span>FoundNearBy</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="px-3 py-6">
          <SidebarGroupLabel className="mb-3 px-3 text-[10px] font-semibold tracking-[0.16em] uppercase">
            Workspace
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <Suspense
              fallback={
                <SidebarItems items={items} pathname={null} badges={badges} />
              }
            >
              <LivePathname
                render={(pathname) => (
                  <SidebarItems
                    items={items}
                    pathname={pathname}
                    badges={badges}
                  />
                )}
              />
            </Suspense>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarRail />
    </Sidebar>
  );
}

/** Desktop sidebar rows — every primary destination is a plain link. */
function SidebarItems({ items, pathname, badges }: NavListProps) {
  return (
    <SidebarMenu className="gap-2">
      {items.map((item) => {
        const active = isNavActive(pathname, item.href);
        const Icon = ICONS[item.icon];
        const badge = formatBadge(badges?.[item.href]);
        return (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton
              aria-current={active ? "page" : undefined}
              isActive={active}
              className="h-11 rounded-xl px-3 text-sm font-medium transition-colors data-active:bg-brand data-active:text-lime data-active:shadow-sm"
              tooltip={badge ? `${item.label} (${badge})` : item.label}
              render={<Link href={item.href} />}
            >
              <Icon strokeWidth={active ? 2.25 : 1.75} />
              <span>{item.label}</span>
            </SidebarMenuButton>
            {badge ? <SidebarMenuBadge>{badge}</SidebarMenuBadge> : null}
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}
