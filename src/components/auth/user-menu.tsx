"use client";

import {
  ChevronDownIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  UserRoundIcon,
} from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOutAction } from "@/server/auth/actions";

type UserMenuProps = {
  displayName: string;
  firstName: string;
  email: string | null;
  roleLabel: string;
  homeHref: string;
};

export function UserMenu({
  displayName,
  firstName,
  email,
  roleLabel,
  homeHref,
}: UserMenuProps) {
  const [isPending, startTransition] = useTransition();

  function handleSignOut() {
    startTransition(async () => {
      await signOutAction();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Open account menu"
        className="inline-flex size-10 items-center justify-center gap-1.5 rounded-full bg-brand text-sm font-semibold text-lime transition active:scale-95 focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none sm:w-auto sm:bg-card sm:px-4 sm:text-ink sm:shadow-sm sm:ring-1 sm:ring-black/[0.06] sm:hover:bg-card/80 sm:data-popup-open:bg-card/80 dark:sm:ring-white/[0.08]"
      >
        {/* Phones: a compact initial avatar (no photo). sm+: first-name pill. */}
        <span aria-hidden className="sm:hidden">
          {firstName.charAt(0).toUpperCase()}
        </span>
        <span className="hidden max-w-[8rem] truncate sm:inline">{firstName}</span>
        <ChevronDownIcon className="hidden size-3.5 text-brand-muted sm:block" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={10}
        className="w-64 rounded-2xl bg-card p-1.5 shadow-xl ring-1 ring-black/[0.06] dark:ring-white/[0.08]"
      >
        <div className="px-2.5 py-2.5">
          <p className="truncate text-sm font-semibold text-ink">
            {displayName}
          </p>
          {email ? (
            <p className="truncate text-xs text-brand-muted">{email}</p>
          ) : null}
          <span className="mt-1.5 inline-flex rounded-full bg-lime/70 px-2 py-0.5 text-[11px] font-semibold text-accent-ink">
            {roleLabel}
          </span>
        </div>

        <DropdownMenuSeparator className="bg-line" />

        <DropdownMenuItem
          render={<Link href={homeHref} />}
          className="rounded-xl px-2.5 py-2 text-sm font-medium text-ink focus:bg-lime/60 focus:text-ink"
        >
          <LayoutDashboardIcon />
          Dashboard
        </DropdownMenuItem>

        <DropdownMenuItem
          render={<Link href="/account" />}
          className="rounded-xl px-2.5 py-2 text-sm font-medium text-ink focus:bg-lime/60 focus:text-ink"
        >
          <UserRoundIcon />
          Account
        </DropdownMenuItem>

        <DropdownMenuItem
          variant="destructive"
          disabled={isPending}
          onClick={handleSignOut}
          className="rounded-xl px-2.5 py-2 text-sm font-medium"
        >
          <LogOutIcon />
          {isPending ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
