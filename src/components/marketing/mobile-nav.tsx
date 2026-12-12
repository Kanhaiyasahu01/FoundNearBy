"use client";

import { MenuIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Home" },
  { href: "/#what-it-does", label: "Product" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/pricing", label: "Pricing" },
  { href: "/#audit", label: "Audit" },
  { href: "/#faq", label: "FAQ" },
] as const;

export function MobileNav() {
  const [open, setOpen] = useState(false);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-10 items-center justify-center rounded-full bg-card text-ink shadow-sm ring-1 ring-black/[0.06]"
      >
        {open ? <XIcon className="size-4" /> : <MenuIcon className="size-4" />}
      </button>

      {open ? (
        <div className="absolute inset-x-3 top-[calc(100%+0.5rem)] rounded-[1.5rem] border border-black/[0.05] bg-card/95 p-3 shadow-xl backdrop-blur-xl">
          <div className="flex flex-col gap-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-full px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-lime/70"
              >
                {link.label}
              </Link>
            ))}
          </div>
          <Link
            href="/login"
            onClick={() => setOpen(false)}
            className={cn(
              buttonVariants({ size: "sm" }),
              "mt-3 h-10 w-full rounded-full font-semibold"
            )}
          >
            Get free audit
          </Link>
        </div>
      ) : null}
    </div>
  );
}
