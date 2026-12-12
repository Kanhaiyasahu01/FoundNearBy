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

export function SiteHeader() {
  return (
    <header className="dark pointer-events-none fixed inset-x-0 top-0 z-50 w-full bg-brand/95 py-3 text-ink backdrop-blur">
      <Container className="relative flex items-center justify-between gap-3">
        <Link
          href="/"
          className="pointer-events-auto font-display text-base font-semibold tracking-tight text-ink sm:text-lg"
        >
          FoundNearBy
        </Link>

        <div className="pointer-events-auto absolute left-1/2 hidden -translate-x-1/2 md:block">
          <NavPill />
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <ThemeToggle className="bg-card/90 backdrop-blur" />
          <Suspense fallback={<HeaderAuthPlaceholder />}>
            <HeaderAuth />
          </Suspense>
          <MobileNav />
        </div>
      </Container>
    </header>
  );
}
