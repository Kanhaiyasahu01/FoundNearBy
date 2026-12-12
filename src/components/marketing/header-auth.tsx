import Link from "next/link";
import { AccountMenu } from "@/components/auth/account-menu";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getSessionUser } from "@/server/auth/session";

/**
 * Suspense fallback while the session loads. Deliberately neutral: showing
 * guest buttons here would flash "Sign in" at signed-in users.
 */
export function HeaderAuthPlaceholder() {
  return (
    <div
      aria-hidden
      className="h-10 w-24 animate-pulse rounded-full bg-white/10 sm:w-40"
    />
  );
}

function HeaderGuestActions() {
  return (
    <>
      <Link
        href="/login"
        className="hidden rounded-full px-3 py-2 text-sm font-semibold text-white/85 transition hover:text-white lg:inline"
      >
        Sign in
      </Link>
      <Link
        href="/login"
        className={cn(
          buttonVariants({ size: "sm" }),
          "hidden h-10 rounded-full bg-lime px-4 font-semibold text-brand hover:bg-lime/90 sm:inline-flex"
        )}
      >
        Get free audit
      </Link>
    </>
  );
}

export async function HeaderAuth() {
  const user = await getSessionUser();
  return user ? <AccountMenu /> : <HeaderGuestActions />;
}
