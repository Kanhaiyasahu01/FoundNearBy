"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Home", id: "home" },
  { href: "/#what-it-does", label: "Product", id: "what-it-does" },
  { href: "/#how-it-works", label: "How it works", id: "how-it-works" },
  { href: "/pricing", label: "Pricing", id: "pricing" },
  { href: "/#audit", label: "Audit", id: "audit" },
  { href: "/#faq", label: "FAQ", id: "faq" },
] as const;

const sectionIds = ["what-it-does", "how-it-works", "audit", "faq"] as const;

type SectionId = (typeof sectionIds)[number];

function isSectionId(value: string): value is SectionId {
  return (sectionIds as readonly string[]).includes(value);
}

type NavPillProps = {
  className?: string;
};

export function NavPill({ className }: NavPillProps) {
  const pathname = usePathname();
  const [sectionId, setSectionId] = useState<string | null>(null);

  useEffect(() => {
    if (pathname !== "/") {
      return;
    }

    const onScrollOrHash = () => {
      const hash = window.location.hash.replace("#", "");
      if (isSectionId(hash)) {
        setSectionId(hash);
        return;
      }
      if (window.scrollY < 120) {
        setSectionId("home");
      }
    };

    const observers: IntersectionObserver[] = [];

    for (const id of sectionIds) {
      const el = document.getElementById(id);
      if (!el) continue;

      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting) {
            setSectionId(id);
          }
        },
        { rootMargin: "-35% 0px -50% 0px", threshold: 0.01 }
      );

      observer.observe(el);
      observers.push(observer);
    }

    onScrollOrHash();
    window.addEventListener("hashchange", onScrollOrHash);
    window.addEventListener("scroll", onScrollOrHash, { passive: true });

    return () => {
      for (const observer of observers) observer.disconnect();
      window.removeEventListener("hashchange", onScrollOrHash);
      window.removeEventListener("scroll", onScrollOrHash);
    };
  }, [pathname]);

  const activeId =
    pathname === "/pricing" ? "pricing" : pathname === "/" ? (sectionId ?? "home") : "";

  return (
    <nav
      className={cn(
        "flex items-center gap-1",
        className
      )}
      aria-label="Primary"
    >
      {links.map((link) => {
        const isActive = activeId === link.id;

        return (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "rounded-full px-3 py-2 text-sm lg:px-4 font-semibold tracking-tight transition-colors",
              isActive
                ? "bg-white/15 text-lime"
                : "text-white/85 hover:bg-white/10 hover:text-white"
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
