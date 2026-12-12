"use client";

import { LogOutIcon } from "lucide-react";
import { useTransition } from "react";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/server/auth/actions";

type SignOutButtonProps = {
  className?: string;
};

/** Full-width sign-out for the Account screen; the dropdown has its own menu item. */
export function SignOutButton({ className }: SignOutButtonProps) {
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(async () => signOutAction())}
      className={cn(
        "flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-line bg-card text-sm font-semibold text-destructive transition active:bg-red-50 dark:active:bg-red-950/50 disabled:opacity-60",
        className
      )}
    >
      <LogOutIcon className="size-4" />
      {isPending ? "Signing out…" : "Sign out"}
    </button>
  );
}
