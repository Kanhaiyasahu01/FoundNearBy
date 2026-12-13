"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type AppChromeProps = {
  children: ReactNode;
  /** Server-rendered sidebar (AppNav placement="sidebar"). */
  sidebar: ReactNode;
  /** Server-rendered account menu. */
  account: ReactNode;
  /** Server-rendered bottom tab bar (phones only). */
  bottomNav: ReactNode;
  /** business switcher (desktop header). */
  businessSwitcher?: ReactNode;
  /** Activity bell (last 24h + earlier actions sheet). */
  activity?: ReactNode;
  /** Restored from the `sidebar_state` cookie on the server. */
  defaultOpen?: boolean;
};

/**
 * Client chrome around the signed-in app: shadcn SidebarProvider + inset.
 * Nav items and account stay server-rendered leaves passed in as children so
 * session reads stay cached and out of this client boundary.
 */
export function AppChrome({
  children,
  sidebar,
  account,
  bottomNav,
  businessSwitcher,
  activity,
  defaultOpen = true,
}: AppChromeProps) {
  return (
    <TooltipProvider>
      <SidebarProvider data-app defaultOpen={defaultOpen} className="bg-paper">
        {sidebar}
        {/* min-w-0 + overflow-x-clip: flex insets default to min-width:auto, which
            lets Home’s edge-bleed insight rail widen the page on phones. */}
        <SidebarInset className="min-w-0 overflow-x-clip bg-paper">
          {/* Same h-16 + border-sidebar-border as SidebarHeader so the corner joins cleanly. */}
          <header className={`fnb-desktop-header sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-sidebar-border bg-sidebar px-4 pt-[env(safe-area-inset-top)] backdrop-blur sm:px-6 md:h-16 md:px-4`}>
            {/* Standard shadcn control: PanelLeft icon. Phones keep the logo + bottom tabs instead. */}
            <SidebarTrigger className="hidden size-9 md:inline-flex" />
            <span className="hidden border-l border-line pl-4 text-sm font-semibold text-brand-muted lg:block">
              Workspace
            </span>
            <Link
              href="/"
              aria-label="FoundNearBy home"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl md:hidden"
            >
              <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-lime">
                FN
              </span>
            </Link>
            <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
              {businessSwitcher}
              {activity}
              <ThemeToggle />
              {account}
            </div>
          </header>
          <div
            className={cn(
              "min-w-0 flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-10",
              "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10"
            )}
          >
            <div className={`mx-auto w-full min-w-0 max-w-6xl fnb-desktop-workspace`}>{children}</div>
          </div>
          {bottomNav}
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
