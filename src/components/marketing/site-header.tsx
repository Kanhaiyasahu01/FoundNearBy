import Link from "next/link";
import { Suspense } from "react";
import {
  HeaderAuth,
  HeaderAuthPlaceholder,
} from "@/components/marketing/header-auth";
import { MobileNav } from "@/components/marketing/mobile-nav";
import { NavPill } from "@/components/marketing/nav-pill";
import { Container } from "@/components/layout/container";
import { ThemeToggle } from "@/components/theme/theme-toggle";

/** One floating forest bar, so the menu reads the same over dark and light sections. */
export function SiteHeader() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 w-full pt-3">
      <Container>
        <div className="pointer-events-auto relative flex items-center justify-between gap-3 rounded-full border border-white/10 bg-brand/95 py-2 pr-2 pl-5 text-white shadow-[0_18px_40px_-24px_rgba(11,31,23,0.9)] backdrop-blur">
          <Link href="/" className="font-display text-lg font-semibold tracking-tight">
            FoundNearBy
          </Link>

          <div className="hidden md:block">
            <NavPill />
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle className="border-white/15 bg-white/10 text-white hover:bg-white/20" />
            <Suspense fallback={<HeaderAuthPlaceholder />}>
              <HeaderAuth />
            </Suspense>
            <MobileNav />
          </div>
        </div>
      </Container>
    </header>
  );
}
