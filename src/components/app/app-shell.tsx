import "@/components/app/desktop-workspace.css";
import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { AppChrome } from "@/components/app/app-chrome";
import {
  AppNav,
  BottomNavPlaceholder,
  SidebarPlaceholder,
} from "@/components/app/app-nav";
import { BusinessSwitcher } from "@/components/app/business-switcher";
import {
  RecentActionsHeader,
  RecentActionsHeaderSkeleton,
} from "@/components/app/recent-actions-header";
import { AccountMenu } from "@/components/auth/account-menu";
import { Container } from "@/components/layout/container";
import { ThemeToggle } from "@/components/theme/theme-toggle";

type AppShellProps = {
  children: ReactNode;
  /**
   * `app` (default): bottom tabs on phones + shadcn collapsible sidebar on desktop.
   * `focused`: logo + account only — for step-by-step flows such as onboarding.
   */
  variant?: "app" | "focused";
};

/**
 * Signed-in app chrome. Mount once from a route-group layout (`(app)` /
 * `(focused)`) so tab changes only swap `{children}` — never remount the shell.
 *
 * - Phones: slim top bar + fixed bottom tab bar
 * - Desktop (md+): shadcn Sidebar (`collapsible="icon"`) + SidebarTrigger icon
 */
export function AppShell({ children, variant = "app" }: AppShellProps) {
  if (variant === "focused") {
    return <FocusedShell>{children}</FocusedShell>;
  }

  // Cookie read is isolated so a suspend only delays SidebarProvider's
  // defaultOpen — children (and the loading.tsx content skeleton) still paint
  // inside the fallback chrome instead of a blank page.
  return (
    <Suspense fallback={<AppShellFallback>{children}</AppShellFallback>}>
      <AppShellReady>{children}</AppShellReady>
    </Suspense>
  );
}

/** Reads the sidebar cookie so collapse state survives a full reload. */
async function AppShellReady({ children }: { children: ReactNode }) {
  const jar = await cookies();
  // shadcn writes `sidebar_state=true|false` from the client on toggle.
  const defaultOpen = jar.get("sidebar_state")?.value !== "false";

  return (
    <AppChrome
      defaultOpen={defaultOpen}
      sidebar={
        <Suspense fallback={<SidebarPlaceholder />}>
          <AppNav placement="sidebar" />
        </Suspense>
      }
      businessSwitcher={
        <Suspense fallback={<div className="hidden h-11 w-40 rounded-full bg-paper-deep md:block" />}>
          <BusinessSwitcher />
        </Suspense>
      }
      activity={
        <Suspense fallback={<RecentActionsHeaderSkeleton />}>
          <RecentActionsHeader />
        </Suspense>
      }
      account={
        <Suspense
          fallback={<div className="size-10 rounded-full bg-paper-deep" />}
        >
          <AccountMenu />
        </Suspense>
      }
      bottomNav={
        <Suspense fallback={<BottomNavPlaceholder />}>
          <AppNav placement="bottom" />
        </Suspense>
      }
    >
      {children}
    </AppChrome>
  );
}

/** Same shape as the ready shell so content does not jump while cookies resolve. */
function AppShellFallback({ children }: { children: ReactNode }) {
  return (
    <div data-app className="flex min-h-dvh overflow-x-clip bg-paper">
      <SidebarPlaceholder />
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-end gap-2 border-b border-line bg-card/80 px-4 backdrop-blur md:h-16 md:px-8">
          <Link href="/" aria-label="FoundNearBy home" className="mr-auto inline-flex size-11 shrink-0 items-center justify-center rounded-xl md:hidden">
            <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-lime">FN</span>
          </Link>
          <div className="size-10 rounded-full bg-paper-deep" />
        </header>
        <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-10">
          <div className={`mx-auto w-full min-w-0 max-w-6xl fnb-desktop-workspace`}>{children}</div>
        </div>
        <BottomNavPlaceholder />
      </div>
    </div>
  );
}

/** Onboarding / focused flows: no sidebar, no bottom tabs. */
function FocusedShell({ children }: { children: ReactNode }) {
  return (
    <div data-app className="flex min-h-dvh flex-col bg-paper">
      <header className="sticky top-0 z-30 border-b border-line bg-card/80 pt-[env(safe-area-inset-top)] backdrop-blur">
        <Container className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6 md:h-16 md:px-8">
          <Link
            href="/"
            className="font-display text-lg font-semibold tracking-tight text-ink"
          >
            FoundNearBy
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Suspense
              fallback={<div className="size-10 rounded-full bg-paper-deep" />}
            >
              <AccountMenu />
            </Suspense>
          </div>
        </Container>
      </header>
      <main className="flex-1 py-6 md:py-10">
        <Container className="px-4 sm:px-6 md:px-8">{children}</Container>
      </main>
    </div>
  );
}

/** Content-only placeholder — shell (nav / sidebar) stays mounted around this. */
export function ContentSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-8 w-40 animate-pulse rounded-full bg-paper-deep" />
      <div className="h-10 w-64 animate-pulse rounded-full bg-paper-deep" />
      <div className="h-48 animate-pulse rounded-3xl bg-paper-deep" />
      <div className="h-28 animate-pulse rounded-3xl bg-paper-deep" />
    </div>
  );
}
